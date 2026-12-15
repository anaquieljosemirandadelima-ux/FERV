# FERV — Auditoria, correção e APK 1.0.2 (5)

Branch `claude/project-thread-bo8x26`. APK: GitHub Actions run 48127797458 (artefato FERV-APK). Data: 2026-12-08.
Status possíveis: APROVADO (verificado com evidência), REPROVADO (verificado e falhou), BLOQUEADO / NÃO EXECUTADO (sem acesso, aparelho ou autorização).

## Causas raiz corrigidas
| Problema | Causa | Correção |
|---|---|---|
| RECORD_AUDIO ausente no APK | `expo-image-picker` com `microphonePermission:false` coloca RECORD_AUDIO na lista de bloqueio | texto da permissão no plugin; APK final contém RECORD_AUDIO |
| Backup de dados | Expo usa `allowBackup=true` por padrão | `android.allowBackup:false`; APK final `allowBackup=0x0` |
| SYSTEM_ALERT_WINDOW | permissão de depuração do React Native | bloqueada em `blockedPermissions`; ausente no APK final |
| Serviço de áudio em 1º plano | `expo-audio` liga reprodução em segundo plano por padrão | desligado (sem FOREGROUND_SERVICE*) |
| Recusa definitiva do microfone | sem orientação | mensagem + abre as configurações do app |
| Visto por último sumia | servidor apagava `presence` após 5 min | retenção de 30 dias (só horário, sem local) |
| Envio lento | 2 chamadas por operação, verificação do token duas vezes com rede, push e limpezas antes da resposta | rota `/call` (1 ida, desafio assinado pelo aparelho, anti-repetição), cache de token 60 s, `waitUntil` |
| Mensagens sumindo / tela travada | envio esperava rede; fila única bloqueava histórico | gravação local imediata, histórico fora da fila |

## Matriz
| Item | Status | Evidência |
|---|---|---|
| Testes unitários (jest) | APROVADO | 127/127 |
| Typecheck (tsc) | APROVADO | sem erros |
| Lint | BLOQUEADO | projeto sem configuração ESLint; `expo lint` exige instalar config |
| Regras Firestore (positivo/negativo) | APROVADO | 40/40 no emulador Firestore (`tests/rules`) |
| Servidor do chat (relay, http, vercel, push, moderação, exclusão) | APROVADO | smokes `tests/chat-v3/*` passando; `/call` recusa repetição, validade fora do intervalo e assinatura forjada |
| Chat cifrado real A→B e B→A (núcleo + SQLCipher) | APROVADO | `runtime-persistence.ts`: fila sem aparelho, reenvio, recibo de entrega, resposta citada, revogação |
| Latência medida (simulação 300 ms/ida, 2 clientes) | APROVADO (simulado) | mensagem seguinte 0,3 s; receber 2 msgs 0,6 s; foto 300 KB 1,6 s |
| Metas p95 do prompt em aparelho físico | BLOQUEADO | sem aparelho físico; medição real precisa de 2 celulares |
| Permissões no APK final | APROVADO | `aapt dump permissions`: RECORD_AUDIO presente, sem SYSTEM_ALERT_WINDOW/FOREGROUND_SERVICE |
| allowBackup | APROVADO | `allowBackup=0x0` |
| Assinatura original e package | APROVADO | `apksigner verify` com SHA-1/SHA-256 da chave do dono; `com.fervo.app` |
| Versão | APROVADO | versionCode 5, versionName 1.0.2, minSdk 24, targetSdk 36 |
| 16 KB (zipalign + ELF) | APROVADO | `zipalign -c -P 16` OK; 31 .so, 0 desalinhadas |
| Instalação e abertura em Android 14 (emulador) | APROVADO | instala, processo vivo após 30 s, 0 crash/ANR, tela de boas-vindas renderizada |
| Tempo de abertura (emulador x86_64) | APROVADO (emulador) | fria 2,1 s / 0,8 s; quente 0,19 s; memória PSS 96 MB |
| APK ARM64 no emulador x86_64 | NÃO EXECUTADO | o emulador não carrega `libreactnative.so` ARM64; teste usa cópia x86_64 do mesmo código (não distribuída) |
| Login Google, chat, áudio, push, câmera em aparelho | BLOQUEADO | exige contas reais e aparelho físico; não automatizável aqui |
| Atualização por cima da 1.0.1 (4) | BLOQUEADO | mesma chave e versionCode maior (5) verificados; instalação por cima não executada em aparelho |
| Stress (1.000 msgs, 100 envios, 30 min) | NÃO EXECUTADO | precisa de 2 aparelhos e sessão longa |
| Comparação visual com o HTML | REPROVADO parcial | telas principais seguem o HTML; faltam Status 24h, Quem viu, selfie, chips Online/Novos, modo escuro, várias fotos |
| Mídia sem limite de tamanho | REPROVADO | servidor gratuito guarda arquivos no Firestore (2 MB/arquivo); fotos são reduzidas e áudio vai até 8 min |
| Servidor publicado | APROVADO | produção Vercel `dpl_9rwrgbGF5K2EJ3PV8LJRUbJ5hFNH` (autorizado, grátis); rollback: redeploy `dpl_EFhL3fWyU76fReBhukhVPp1pcN3q` |

## Pendências para declarar pronto para lançamento
1. Teste em 2 celulares físicos (Android 13 ARM64): login, chat A↔B, áudio, foto, push, visto por último, localização, atualização por cima da 1.0.1.
2. Medir p95 real de envio/entrega nesses aparelhos.
3. Itens visuais do HTML que dependem de backend novo.
