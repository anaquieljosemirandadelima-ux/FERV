# FERV — Etapa 02: autenticação, cadastro, sessão e navegação
- Android: Google Sign-In nativo e credencial Firebase. Web: popup Firebase com seleção de conta.
- Nenhuma senha local ou credencial administrativa no cliente.
- Cadastro transacional, idempotente, com nome, data de nascimento, autodeclaração e aceite.
- Regras de idade calculada no calendário UTC, data privada e idade pública coerente no momento da criação.
- Proteção das rotas por estado autenticado, cadastro incompleto ou sessão encerrada.
- Reabertura de sessão pelo Firebase; recuperação de falhas e troca de conta; prevenção de cliques repetidos.
- Testes unitários, TypeScript e testes Firestore em emulador.
- Pendências externas: conferir domínios OAuth web e validar em aparelho físico; termos e política definitivos e verificação documental pertencem ao escopo de segurança/LGPD. A idade continua autodeclarada, não verificada documentalmente.
- Não promover código/regras ao ambiente de produção antes da conclusão e dos testes do conjunto. O APK final será gerado com todas as etapas integradas.
