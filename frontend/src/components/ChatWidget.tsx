import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import { envoyerChat } from '../api/ai';

interface Message {
  de: 'bot' | 'moi';
  texte: string;
  lien?: string | null;
  libelle?: string | null;
}

const BIENVENUE: Message = {
  de: 'bot',
  texte: 'Bonjour ! Je peux vous aider à signaler une panne, suivre une réclamation ou utiliser le site.',
};

const SUGGESTIONS = ['Comment signaler une panne ?', 'Où voir mes réclamations ?', 'Le wifi ne marche pas'];

export default function ChatWidget() {
  const [ouvert, setOuvert] = useState(false);
  const [messages, setMessages] = useState<Message[]>([BIENVENUE]);
  const [saisie, setSaisie] = useState('');
  const [attente, setAttente] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, attente]);

  const envoyer = async (texte: string) => {
    const message = texte.trim();
    if (!message || attente) return;
    setMessages((m) => [...m, { de: 'moi', texte: message }]);
    setSaisie('');
    setAttente(true);
    try {
      const r = await envoyerChat(message);
      setMessages((m) => [...m, { de: 'bot', texte: r.reponse, lien: r.lien, libelle: r.libelle }]);
    } catch {
      setMessages((m) => [...m, { de: 'bot', texte: "Désolé, je n'arrive pas à répondre pour le moment." }]);
    } finally {
      setAttente(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void envoyer(saisie);
  };

  if (!ouvert) {
    return (
      <button type="button" className="chat-fab" onClick={() => setOuvert(true)} aria-label="Ouvrir l'assistant">
        <MessageCircle size={24} />
      </button>
    );
  }

  return (
    <div className="chat-panel" role="dialog" aria-label="Assistant ISETCare">
      <div className="chat-header">
        <MessageCircle size={18} /> Assistant ISETCare
        <button type="button" className="chat-close" onClick={() => setOuvert(false)} aria-label="Fermer">
          <X size={18} />
        </button>
      </div>

      <div className="chat-messages">
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.de === 'bot' ? 'chat-msg-bot' : 'chat-msg-user'}`}>
            {m.texte}
            {m.lien && (
              <div style={{ marginTop: '0.4rem' }}>
                <Link to={m.lien} onClick={() => setOuvert(false)}>{m.libelle ?? 'Ouvrir'} →</Link>
              </div>
            )}
          </div>
        ))}
        {messages.length === 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="btn btn-small" onClick={() => void envoyer(s)}>{s}</button>
            ))}
          </div>
        )}
        {attente && <div className="chat-msg chat-msg-bot chat-typing">…</div>}
        <div ref={fin} />
      </div>

      <form className="chat-form" onSubmit={onSubmit}>
        <input
          value={saisie}
          onChange={(e) => setSaisie(e.target.value)}
          placeholder="Votre question…"
          aria-label="Votre question"
          maxLength={500}
        />
        <button type="submit" disabled={attente || !saisie.trim()} aria-label="Envoyer">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
