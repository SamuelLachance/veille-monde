#!/usr/bin/env bash
# Installe un point de lecture sur un serveur Ubuntu : ./installer.sh <pays> <cle-de-deploiement>
set -euo pipefail
PAYS="${1:?pays}"; CLE="${2:?chemin de la clé de déploiement}"
[[ "$PAYS" =~ ^[a-z-]+$ ]] || { echo "Pays invalide"; exit 1; }
CLE="$(readlink -f "$CLE")"; chmod 600 "$CLE"
node -e 'process.exit(Number(process.versions.node.split(".")[0])>=20?0:1)' || { echo "Installez Node 20 ou plus"; exit 1; }
export GIT_SSH_COMMAND="ssh -i '$CLE' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
[ -d "$HOME/veille" ] || git clone -q --depth 1 git@github.com:SamuelLachance/veille-monde.git "$HOME/veille"
cat > "$HOME/veille-point.sh" <<FIN
#!/usr/bin/env bash
set -euo pipefail
export GIT_SSH_COMMAND="$GIT_SSH_COMMAND"
cd "\$HOME/veille" && git fetch -q --depth 1 origin main && git reset -q --hard origin/main
node outils/point.js --pays $PAYS
[ -f data/flux/point-$PAYS/signaux.json ] || exit 0
t=\$(mktemp -d); cp data/flux/point-$PAYS/signaux.json "\$t"/; cd "\$t"; git init -q -b point-$PAYS; git add .
git -c user.name=point -c user.email=point@users.noreply.github.com commit -qm "Point $PAYS"
git push -q --force git@github.com:SamuelLachance/veille-monde.git point-$PAYS; rm -rf "\$t"
FIN
chmod 700 "$HOME/veille-point.sh"
( crontab -l 2>/dev/null | grep -v veille-point.sh || true; echo "*/15 * * * * flock -n /tmp/veille-point.lock $HOME/veille-point.sh >> $HOME/veille-point.log 2>&1" ) | crontab -
echo "Point $PAYS installé."
