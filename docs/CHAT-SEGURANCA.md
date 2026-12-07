# FERV — Contrato de transporte e segurança do chat

## Estado
Transporte de envelopes e regras de autorização implementados na branch de integração. Nenhuma tela deve chamar esse transporte antes de concluir e homologar a criptografia. Base64 é codificação, não criptografia. A validação do formato no Firestore não prova que o conteúdo está criptografado.

## Requisitos ainda obrigatórios
- Selecionar uma biblioteca e um protocolo de E2EE consolidados, compatíveis com React Native/Android, com verificação de identidade e proteção de chaves privadas.
- Gerar e guardar chaves de dispositivos em armazenamento seguro, nunca em Firestore ou AsyncStorage em claro.
- Proteger contra troca indevida de chaves e adulteração. Definir estratégia de renovação e recuperação do histórico.
- Definir como tratar múltiplos dispositivos, envio offline, confirmação de entrega e leitura, repetição e ordenação.
- Validar criptografia e descriptografia entre duas instalações, inclusive após reiniciar; testar recusa de chaves incorretas e mensagens adulteradas.
- Usar somente criptogramas no transporte, sem metadados que contenham texto ou mídias privadas em claro.

## Controle de acesso
Mensagens ficam sob a solicitação aceita. Remetente e destinatário são os únicos participantes autorizados; bloqueios negam novos acessos e escritas. Mensagens são append-only. Preferências de arquivamento e silêncio ficam em coleção privada. O contrato é provisório até a seleção do protocolo.

## Produção
Não publicar regras, habilitar chat ou anunciar E2EE concluída sem homologação e revisão da implementação criptográfica. Não enviar credenciais administrativas ao cliente.
