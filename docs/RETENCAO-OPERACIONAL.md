# FERV — Retenção operacional e privacidade
Regras técnicas implementadas; não é uma declaração de conformidade jurídica nem política pública aprovada.
- Desafios de autenticação: 120 segundos, filtrados na próxima emissão. Sinalização de P2P: 3 minutos, limpeza periódica no servidor. Chamadas: convite de 60 segundos, máximo 30 minutos e lease de 90 segundos, SDP removido ao encerrar/expirar.
- Upload incompleto: 30 minutos; anexos comuns: 7 dias; cópias compartilhadas: prazo da concessão original. O servidor limpa ciphertext expirado, partes e quota com transação. Álbuns próprios completos não expiram automaticamente. Registros antigos sem cleanupAt continuam sujeitos à limpeza no próximo upload.
- Tokens FCM: 30 dias sem renovação; remoção de token expirado e vínculo de conta. Eventos sociais antigos não podem disparar push após 24 h. A entrega em dispositivos depende da plataforma.
- Denúncias e auditoria: não apagar automaticamente antes de definir política de retenção com o responsável pelo tratamento. Solicitações de exclusão e restrições residuais têm finalidade de impedir reutilização de sessão e registrar processamento; prazo de retenção exige aprovação. Não há acesso de moderador ao conteúdo cifrado. Cópias exportadas e cópias recebidas por terceiros não podem ser removidas remotamente.
- O worker de exclusão continua desativado por padrão e precisa dos índices e permissões Admin. O servidor só executa limpeza operacional quando habilitado. Sem produção ou serviço pago nesta alteração.

- Novos pins de contato têm separador inequívoco por conta e índice persistente. Pins antigos V2 são chaves públicas de verificação, têm separador ambíguo e não podem ser apagados por prefixo sem risco a outra conta; exigem reconfirmação. O cofre Android não permite enumerar chaves antigas.

- Células de descoberta com 24 horas e registros de presença com cinco minutos são removidos pelo worker, usando as janelas já existentes no aplicativo. A transação confirma o prazo novamente antes de apagar e preserva dados renovados.

- Arquivos temporários em texto claro: apagar cópias de mídia selecionada e gravações após leitura/descarte, remover prévias/exportações temporárias ao fechar e limpar pastas de cache descartáveis do FERV/Expo no início frio antes de montar telas. Arquivos originais da galeria, documentos externos e bancos criptografados nunca entram nessa limpeza. Não é garantia de sobrescrita forense de armazenamento flash.

- Jobs de push concluídos ou abandonados: metadados (ator, alvo, estado) removidos 48 h após a criação, pois a entrega só é permitida por 24 h. Jobs com lease ativo são preservados. Proposta de retenção de registros de segurança e textos públicos: [PRIVACIDADE-TERMOS-PROPOSTA.md](PRIVACIDADE-TERMOS-PROPOSTA.md) (não aprovada).
