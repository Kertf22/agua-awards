#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd -P)
bot="$root/bot"
case "${1:-}" in
  teste)
    listener=(npm run sandbox:dev -- --sandbox-only)
    monitor=monitor:only
    ;;
  principal)
    listener=(npm start)
    monitor=monitor
    ;;
  *) echo 'Uso: bash scripts/whatsapp-rex.sh teste|principal' >&2; exit 2 ;;
esac

title="Água • Grupo $1"
for tool in rex jq npm pgrep lsof; do
  command -v "$tool" >/dev/null || { echo "Falta instalar: $tool" >&2; exit 1; }
done

# Os dois modos compartilham as mesmas credenciais do WhatsApp.
if running=$(pgrep -fl 'node .*src/whatsapp-listener[.]ts'); then
  tab=$(rex window ls --json | jq -r --arg title "$title" '[.windows[] | select(.label == $title)] | last | .window_id // empty')
  if [[ -n "$tab" ]] && { [[ $1 == teste && $running == *--sandbox-only* ]] || [[ $1 == principal && $running != *--sandbox* && $running != *--groups* ]]; }; then
    echo 'Bot já iniciado. Abrindo a aba existente.'
    exec rex focus "$tab"
  fi
  echo 'WhatsApp já em uso. Feche a aba do bot anterior antes de trocar de grupo.' >&2
  exit 1
fi

start_site=false
if [[ $1 == teste ]]; then
  if pid=$(lsof -nP -tiTCP:3000 -sTCP:LISTEN); then
    if ! lsof -a -p "$pid" -d cwd -Fn | grep -Fxq "n$root"; then
      echo 'Porta 3000 ocupada por outro projeto. Libere a porta antes de iniciar.' >&2
      exit 1
    fi
    echo 'Usando o servidor DEV já aberto na porta 3000.'
  else
    command -v bun >/dev/null || { echo 'Falta instalar: bun' >&2; exit 1; }
    start_site=true
  fi
fi

pane=$(rex window new "$title" -c "$bot" --json -- "${listener[@]}" | jq -er '.block_ids[0]')
metrics=$(rex split -b "$pane" --split=right --ratio 50 --focus=false --label "Grupo $1 • Métricas" -c "$bot" --json -- npm run "$monitor" | jq -er '.block_ids[0]')
if [[ $start_site == true ]]; then
  rex split -b "$metrics" --split=below --ratio 35 --focus=false --label 'Site DEV • MCP' -c "$root" -- bun run dev --hostname 127.0.0.1 --port 3000
fi
