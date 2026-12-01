# lance l'api du modele sur le port 5000
# -Entrainer : entraine et affiche les resultats
param([switch]$Entrainer)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:PYTHONIOENCODING = 'utf-8'

# premier lancement : creation du venv + installation des librairies
if (-not (Test-Path '.\.venv\Scripts\python.exe')) {
    $python = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $python) { $python = 'py' }
    & $python -m venv .venv
    & .\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -r requirements.txt
}

if ($Entrainer) {
    & .\.venv\Scripts\python.exe entrainement.py
} else {
    & .\.venv\Scripts\python.exe app.py
}
