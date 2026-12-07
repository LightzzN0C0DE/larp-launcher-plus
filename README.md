# LARP Launcher Plus

[English](README.en.md) · Português

Launcher de código aberto para o **[larp](https://github.com/larpcity/larp)** (camada de compatibilidade Xbox Series → Windows D3D12), com suporte às builds **NVIDIA** e **AMD** e um **relatório de log opcional** para os mantenedores verem o que quebra no PC dos outros.

É um fork do [launcher-larp](https://github.com/silviohmartins/launcher-larp) de **silviohmartins** (GPL-3.0). Todo o crédito das funções de base é dele. Aqui entram o relatório de log, o endurecimento de segurança e a transparência descritos abaixo.

> Este launcher **não** contém nem baixa arquivos do jogo. Você precisa ter o jogo e o larp por conta própria.

## O que ele faz

- **Modo híbrido**: grava as opções nativas do larp em `settings.ini` / `menu_style.ini` (o menu F10 continua funcionando ao vivo) e passa por variável de ambiente só o que não tem opção nativa.
- **Console Series X / Series S**, perfis de entrada (teclado e mouse, Xbox, PlayStation), editor do `controls.ini`, DualSense (hápticos, lightbar, gatilhos).
- **Pré-compilação de shaders** (`LARP_PRELOAD=1`).
- **Checagem em um clique**: VRAM, arquivos do jogo presentes, shader heap da NVIDIA, conflitos com Steam Input / DS4Windows / reWASD.
- **Atualizador** das builds oficiais do larp, NVIDIA e AMD, com **SHA-256 obrigatório** (ver abaixo).
- **Log ao vivo** (`play.log`), leitura do código de saída depois de um crash, modo bisect e botão de ZIP dos logs (`larp zip-logs`).
- Páginas de saves (backup e restauração), mods e cache.
- **Relatório de log opcional** com prévia do que sai do seu PC.
- **Modo leve ao jogar** (ligado por padrão): quando o jogo abre, a interface fecha e fica só um processo pequeno (~10 MB) gravando o log. Quando o jogo fecha, a janela volta com o resultado da sessão. Parado na tela, o launcher usa 0% de CPU (só reage a eventos, sem polling).
- **Aviso de versão nova** do larp para a sua build (NVIDIA ou AMD), com uma consulta ao GitHub quando o launcher abre.

## Baixar e verificar

1. Baixe o ZIP em [Releases](../../releases). Ele é compilado pelo GitHub Actions a partir do código desta tag.
2. Confira o hash no PowerShell e compare com a tabela da release ou com o `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\larp-launcher-plus.exe
   ```
3. Opcional, prova de origem do build: `gh attestation verify .\larp-launcher-plus.exe --repo LightzzN0C0DE/larp-launcher-plus`
4. Extraia onde quiser e abra o `larp-launcher-plus.exe`. Não precisa de instalador nem de admin.

### Requisitos

- Windows 10 ou 11, 64 bits (o mesmo que o larp exige).
- Não precisa instalar vcruntime nem outro pacote: o runtime do Visual C++ vai embutido no `.exe`, o UCRT já vem com o Windows e o larp traz as DLLs dele na pasta `bin`.
- A interface usa o **Microsoft Edge WebView2 Runtime**, que já vem no Windows 11 e no Windows 10 com o Edge atualizado. Se o launcher não abrir (por exemplo, num Windows "debloatado" sem o Edge), instale o [WebView2 Runtime (Evergreen Bootstrapper)](https://developer.microsoft.com/microsoft-edge/webview2/) da Microsoft.

## Builds NVIDIA e AMD

O larp publica as duas builds no repositório oficial [`larpcity/larp`](https://github.com/larpcity/larp/releases):

| Build | Release | Arquivos |
| --- | --- | --- |
| NVIDIA | `vX.Y.Z` | `larp-vX.Y.Z-windows-FULL.zip` / `-UPDATE.zip` |
| AMD | `vX.Y.Z-amd.N` (pré-release) | `larp-vX.Y.Z-amd.N-windows-amd-FULL.zip` / `-UPDATE.zip` |

Na aba **Atualizador**, o canal `auto` escolhe pela sua GPU. Você também pode fixar `nvidia` ou `amd`. Seus `data\`, `cache\`, `logs\`, `mods\`, `controls.ini`, `options.ini` e `game-dir.txt` são preservados.

### Builds Plus (com correções)

Em **Atualizador → Origem das builds**, escolha **Plus** para receber correções nossas que ainda não estão no larp oficial. Elas vêm do fork público [`LightzzN0C0DE/larp-1`](https://github.com/LightzzN0C0DE/larp-1) (veja `PLUS.md` lá):

- branch `plus` (base NVIDIA `vX.Y.Z`) e `plus-amd` (base AMD `vX.Y.Z-amd.N`), cada uma com só os commits extras por cima do oficial;
- tags `vX.Y.Z-plus.N` e `vX.Y.Z-amd.N-plus.N`, compiladas pelo GitHub Actions a partir desse código, com SHA-256 e attestation;
- é só um **UPDATE** (`larp.exe` e `BUILD.txt`) que vai por cima do oficial da mesma versão. O launcher recusa instalar se o oficial certo não estiver instalado. Nada além disso do pacote oficial é redistribuído.

## Atualização do próprio launcher

Ao abrir, o launcher consulta as releases deste repositório. Se houver versão nova, ele baixa o `larp-launcher-plus.exe`, confere o SHA-256 publicado pelo GitHub, troca o `.exe` (o antigo vira `.old` e é apagado no próximo início) e reabre. Nunca enquanto o jogo roda. Dá para desligar em **Atualizador → Launcher** e atualizar só com um clique.

## Relatório de log (opcional)

Na aba **Diagnóstico & Logs** há o cartão **Enviar relatório de log**. Nada é enviado sem que você:

1. clique em **Preparar e ver o relatório**: o launcher monta o relatório no seu PC e já remove os dados pessoais;
2. leia o JSON exato que vai ser enviado (ele aparece inteiro na tela);
3. marque a caixa de consentimento;
4. clique em **Enviar**.

Depois de um crash de GPU (device removed/hung), o launcher liga sozinho o diagnóstico de GPU do larp (`LARP_D3D12_DRED`) nas sessões seguintes, até uma terminar sem crash. Assim o próximo relatório já mostra o comando que travou a placa. Em jogo normal ele fica desligado e não custa FPS. Dá para desligar em **Diagnóstico**.

Você recebe um ID curto (ex.: `LR-7K3Q9XPA`) para colar no Discord.

**O que vai:** o final do `play.log` e do `crashes.log` do larp, as versões do larp e do launcher, GPU, VRAM, driver, RAM, versão do Windows, as opções do launcher que estavam ligadas (perfil, flags de diagnóstico; sem caminhos e sem valores de variáveis personalizadas), o texto que você escrever e, se você preencher, o seu nick do Discord (para a gente saber de quem é o log e te responder).

**O que nunca vai:** arquivos do jogo, dumps, minidumps, saves, prints, nome de usuário, nome do PC, IP e valores de variáveis de ambiente. Caminhos como `C:\Users\Fulano\...` viram `C:\Users\<user>\...`, e as pastas do jogo e do larp viram `<game-dir>` e `<larp-dir>`. O jogo tem um envio próprio de minidumps para um serviço de terceiros. O launcher não mexe nisso.

**Para onde vai e quem lê:** para um único endereço, um Cloudflare Worker cujo código está em [`worker/`](worker/). A Cloudflare opera a infraestrutura. Só os mantenedores do launcher leem os relatórios, num bucket R2 privado (apagado depois de 30 dias) e/ou num canal privado do Discord. O IP é usado só para limitar o envio a 3 por minuto e não é guardado. Nenhum segredo (como URL de webhook) fica no launcher.

**Ler o seu próprio log:** abra a pasta `Larp\logs\` (há um botão na aba Diagnóstico) e abra o `play.log` no Bloco de Notas. Os crashes ficam em `Larp\data\<TitleId>\crashes.log`. Esses arquivos ficam só no seu PC.

## Transparência (antivírus e revisão)

- Código aberto, sem ofuscação, compilado no GitHub Actions com hash e attestation.
- **Rede**, e só estes endereços:
  - `api.github.com/repos/larpcity/larp/releases`, `api.github.com/repos/gamingwithhomie/larp/releases` e `codeberg.org/api/v1/repos/larpcity/larp/releases`, para listar as releases do larp;
  - `api.github.com/repos/LightzzN0C0DE/larp-1/releases` (builds Plus) e `api.github.com/repos/LightzzN0C0DE/larp-launcher-plus/releases/latest` (atualização do launcher);
  - downloads só de `github.com/larpcity/larp/releases/download/`, `github.com/gamingwithhomie/larp/releases/download/`, `codeberg.org/larpcity/larp/releases/download/`, `github.com/LightzzN0C0DE/larp-1/releases/download/` e, para o próprio launcher, `github.com/LightzzN0C0DE/larp-launcher-plus/releases/download/`, e **só se a release publicar SHA-256** (o digest do GitHub ou a tabela nas notas). Sem hash, a instalação é recusada;
  - o endpoint do relatório, só quando você clica em Enviar.
- **Sem PowerShell oculto** e sem `-ExecutionPolicy Bypass`. GPU e VRAM são lidas por WMI e pelo registro, em modo só leitura.
- **Admin só quando você clica**, sempre pelo aviso do Windows (UAC):
  - exclusão do Windows Defender só para a pasta `cache\pipelines` do larp. O comando exato aparece na tela antes e roda numa janela visível;
  - `larp.exe nv-profile`, do próprio larp, para o shader heap da NVIDIA.
- Nenhuma telemetria automática.

## Publicar o Worker (mantenedores)

Precisa de uma conta Cloudflare (o plano gratuito basta) e do Node.js.

```powershell
cd worker
npm install
npx wrangler login
npx wrangler r2 bucket create larp-reports
npx wrangler secret put DISCORD_WEBHOOK_URL   # opcional: cole o webhook de um canal PRIVADO
npx wrangler deploy
```

1. No painel da Cloudflare, em **R2 › larp-reports › Settings › Object lifecycle rules**, crie uma regra que apague os objetos depois de 30 dias.
2. Opcional: limite global por dia. Rode `npx wrangler kv namespace create DAILY`, cole o id no `wrangler.toml` e publique de novo.
3. Copie a URL que o deploy mostrar (ex.: `https://larp-report.<sua-conta>.workers.dev`). Ponha essa URL em **GitHub › Settings › Secrets and variables › Actions › Variables** como `LARP_REPORT_ENDPOINT`. Não é segredo.
4. Gere uma nova tag. A próxima release já vem com o envio ligado e mostra o endpoint nas notas.

Para ler um relatório, abra `reports/<ID>.json` no R2 ou veja a mensagem no canal do Discord.

## Compilar do código

Precisa de Node.js 22+ e Rust estável (MSVC).

```powershell
npm ci
npx tauri dev                    # desenvolvimento
$env:LARP_REPORT_ENDPOINT = "https://larp-report.<conta>.workers.dev"   # opcional
npx tauri build --no-bundle      # src-tauri\target\release\larp-launcher-plus.exe
cargo test --manifest-path src-tauri/Cargo.toml
node --test worker/test/worker.test.js
```

## Licença e créditos

GPL-3.0-or-later (ver [LICENSE](LICENSE)).

- Launcher original: [silviohmartins/launcher-larp](https://github.com/silviohmartins/launcher-larp) (GPL-3.0). O histórico de commits dele está preservado neste repositório.
- larp: [larpcity/larp](https://github.com/larpcity/larp).
