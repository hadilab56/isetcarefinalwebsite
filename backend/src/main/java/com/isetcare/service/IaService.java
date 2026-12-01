package com.isetcare.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.isetcare.dto.AiDtos.AiAnalysis;
import com.isetcare.dto.AiDtos.AiRecommendation;
import com.isetcare.dto.InterventionDtos.HistoriqueDto;
import com.isetcare.model.Reclamation;
import com.isetcare.repository.ReclamationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

// appel du modele python (ai-service), sinon mots-cles
@Service
public class IaService {

    private static final Logger log = LoggerFactory.getLogger(IaService.class);
    private static final List<String> CATEGORIES = List.of(RulesClassifier.CATEGORIES);
    private static final List<String> PRIORITES = List.of("BASSE", "MOYENNE", "HAUTE", "URGENTE");

    private final String aiUrl;
    private final String trainToken;
    private final ReclamationRepository reclamations;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    public IaService(@Value("${app.ai.url:http://localhost:5000}") String aiUrl,
                     @Value("${app.ai.train-token:}") String trainToken,
                     ReclamationRepository reclamations) {
        this.aiUrl = aiUrl.endsWith("/") ? aiUrl.substring(0, aiUrl.length() - 1) : aiUrl;
        this.trainToken = trainToken == null ? "" : trainToken.trim();
        this.reclamations = reclamations;
        log.info("IA : modèle ISETCare attendu sur {}", this.aiUrl);
    }

    public AiAnalysis analyser(String description, String typeEquipement) {
        AiAnalysis regles = RulesClassifier.analyser(description, typeEquipement);
        if (description == null || description.isBlank()) return regles;
        try {
            AiAnalysis m = modele(description, typeEquipement);
            if (regles.regleSecuriteAppliquee() && !"URGENTE".equals(m.prioriteSuggeree())) {
                return new AiAnalysis(m.categorieSuggeree(), m.typePanneProbable(), "URGENTE", m.scoreConfiance(),
                        m.confiances(), true, m.aVerifier(), m.source(),
                        m.explication() + " Priorité urgente imposée par la règle de sécurité.");
            }
            return m;
        } catch (Exception e) {
            log.warn("Modèle IA indisponible ({}), repli sur les mots-clés.", e.getMessage());
            return regles;
        }
    }

    private AiAnalysis modele(String description, String typeEquipement) throws Exception {
        Map<String, Object> corps = Map.of(
                "description", description,
                "typeEquipement", typeEquipement == null ? "" : typeEquipement);
        JsonNode r = appeler("/predire", corps, Duration.ofSeconds(5));

        String categorie = r.path("categorie").asText("Autre");
        if (!CATEGORIES.contains(categorie)) categorie = "Autre";
        String priorite = r.path("priorite").asText("MOYENNE");
        if (!PRIORITES.contains(priorite)) priorite = "MOYENNE";
        double confiance = Math.max(0, Math.min(1, r.path("confiance").asDouble(0.5)));

        Map<String, Double> confiances = new LinkedHashMap<>();
        r.path("probabilitesCategorie").fields().forEachRemaining(f -> confiances.put(f.getKey(), f.getValue().asDouble()));
        if (confiances.isEmpty()) confiances.put(categorie, confiance);

        String explication = "Prédiction du modèle ISETCare entraîné sur les réclamations.";
        JsonNode proche = r.path("exempleLePlusProche");
        if (proche.hasNonNull("description")) {
            explication += " Panne la plus proche connue : « " + proche.path("description").asText() + " ».";
        }
        return new AiAnalysis(categorie, r.path("typePanne").asText("Non déterminé"), priorite,
                Math.round(confiance * 100) / 100.0, confiances, false, confiance < 0.6, "modele", explication);
    }

    public JsonNode infosModele() {
        try {
            return appeler("/modele", null, Duration.ofSeconds(5));
        } catch (Exception e) {
            throw new IllegalStateException("Le service d'IA ne répond pas (" + aiUrl + ").");
        }
    }

    // chatbot : reponse du modele python, ou message par defaut s'il ne repond pas
    public JsonNode chat(String message) {
        try {
            return appeler("/chat", Map.of("message", message), Duration.ofSeconds(5));
        } catch (Exception e) {
            return json.createObjectNode().put("reponse",
                    "L'assistant n'est pas disponible pour le moment. Pour signaler une panne, utilisez le menu « Signaler une panne ».");
        }
    }

    // envoie les reclamations de la base au modele pour le re-entrainer
    @Transactional(readOnly = true)
    public JsonNode entrainer() {
        List<Map<String, Object>> exemples = new ArrayList<>();
        for (Reclamation r : reclamations.findAll()) {
            if (r.getCategorie() == null || !CATEGORIES.contains(r.getCategorie()) || r.getPriorite() == null) continue;
            Map<String, Object> e = new HashMap<>();
            e.put("description", r.getDescription());
            e.put("categorie", r.getCategorie());
            e.put("priorite", r.getPriorite().name());
            if (r.getEquipement() != null && r.getEquipement().getType() != null)
                e.put("typeEquipement", r.getEquipement().getType().getLibelle());
            exemples.add(e);
        }
        try {
            return appeler("/entrainer", Map.of("exemples", exemples), Duration.ofSeconds(60));
        } catch (Exception e) {
            throw new IllegalStateException("Le service d'IA ne répond pas (" + aiUrl + ").");
        }
    }

    private JsonNode appeler(String chemin, Object corps, Duration delai) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder().uri(URI.create(aiUrl + chemin)).timeout(delai);
        if (corps == null) {
            b.GET();
        } else {
            b.header("Content-Type", "application/json")
             .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(corps)));
        }
        if (!trainToken.isEmpty()) b.header("X-Train-Token", trainToken);
        HttpResponse<String> res = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) throw new IllegalStateException("HTTP " + res.statusCode());
        return json.readTree(res.body());
    }

    // US33 : reparer / surveiller / remplacer
    public AiRecommendation recommander(HistoriqueDto h, LocalDate dateAcquisition, Integer dureeVieMois) {
        double prix = h.prixAchat() == null ? 0 : h.prixAchat().doubleValue();
        double cout = h.coutCumule() == null ? 0 : h.coutCumule().doubleValue();
        double ratio = prix > 0 ? Math.round(100.0 * cout / prix) / 100.0 : 0;
        long pannes12 = h.reclamations().stream()
                .filter(r -> r.dateCreation() != null && r.dateCreation().isAfter(LocalDateTime.now().minusMonths(12)))
                .count();

        List<String> raisons = new ArrayList<>();
        int score = 0;
        if (ratio >= 0.8) { score += 50; raisons.add("Les réparations ont coûté " + pct(ratio) + " du prix d'achat."); }
        else if (ratio >= 0.4) { score += 25; raisons.add("Les réparations atteignent " + pct(ratio) + " du prix d'achat."); }
        else if (prix > 0) raisons.add("Coût des réparations faible (" + pct(ratio) + " du prix d'achat).");

        if (pannes12 >= 5) { score += 30; raisons.add(pannes12 + " pannes sur les 12 derniers mois : équipement peu fiable."); }
        else if (pannes12 >= 3) { score += 15; raisons.add(pannes12 + " pannes sur les 12 derniers mois."); }
        else raisons.add(pannes12 + " panne(s) sur les 12 derniers mois.");

        if (dateAcquisition != null && dureeVieMois != null && dureeVieMois > 0) {
            long age = ChronoUnit.MONTHS.between(dateAcquisition, LocalDate.now());
            if (age >= dureeVieMois) { score += 20; raisons.add("Durée de vie estimée dépassée (" + age + " mois / " + dureeVieMois + ")."); }
            else if (age >= dureeVieMois * 0.8) { score += 10; raisons.add("Proche de la fin de vie (" + age + " mois / " + dureeVieMois + ")."); }
        }
        if (h.dureeIndisponibiliteJours() >= 14) {
            score += 10;
            raisons.add(h.dureeIndisponibiliteJours() + " jours d'indisponibilité cumulés.");
        }

        score = Math.min(score, 100);
        String decision = score >= 60 ? "REMPLACER" : score >= 30 ? "SURVEILLER" : "REPARER";
        String message = switch (decision) {
            case "REMPLACER" -> "Le remplacement est recommandé : l'équipement coûte plus qu'il ne rapporte.";
            case "SURVEILLER" -> "À surveiller : pannes ou coûts en hausse, réévaluer à la prochaine panne.";
            default -> "La réparation reste rentable.";
        };
        return new AiRecommendation(decision, message, score, ratio, raisons);
    }

    private static String pct(double ratio) {
        return Math.round(ratio * 100) + " %";
    }
}
