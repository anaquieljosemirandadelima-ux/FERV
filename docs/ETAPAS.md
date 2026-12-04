# Andamento

| # | Etapa | Situação |
|---|---|---|
| 1 | Autenticação e cadastro | **Feita no código.** Testada sem servidor; falta testar com seu projeto Firebase. |
| 2 | Perfis e edição | **Parcial:** textos, medidas e listas salvos no Firestore. Falta enviar fotos e vídeo (Firebase Storage). |
| 3 | Localização e pessoas por perto | Só a base: geohash, posição aproximada e distância arredondada, com testes. Falta a tela e a consulta. |
| 4 | Curtidas e favoritos | Não começou. |
| 5 | Solicitações de mensagens | Não começou. |
| 6 | Conversas criptografadas | Não começou. O painel de anexos já está pronto como componente. |
| 7 | Transferência P2P (WebRTC) | Não começou. |
| 8 | Álbuns privados | Não começou. |
| 9 | Status e notificações (FCM) | Não começou. |
| 10 | Videochamadas | Não começou. |
| 11 | Privacidade, moderação e segurança | Só as regras do Firestore da etapa 1. |
| 12 | Testes de integração e ponta a ponta | Testes de unidade e de componente; testes das regras escritos, mas ainda não rodados. |

As abas de módulos que não estão prontos mostram "Ainda não está pronto" e o número da etapa. Não há dados de mentira.

## Decisões

- **Expo + React Native + Firebase JS SDK**: um código para Android, iOS e web, e dá para testar tudo no navegador. React Native Firebase fica para quando precisar de Crashlytics ou Analytics.
- **Login**: no Android e iOS usa o Google Sign-In nativo e depois o Firebase; na web, a janela do próprio Firebase. Do Google vêm só nome, e-mail e foto.
- **Idade**: a data de nascimento é informada pela pessoa no cadastro (o aniversário do Google exige uma permissão sensível e não prova a idade). As regras do Firestore conferem os 18 anos no servidor. A verificação por documento ou selfie fica para a etapa 11.
- **Dados**: `users/{uid}` guarda os dados privados (e-mail, data de nascimento) e só o dono lê. `profiles/{uid}` guarda o perfil público, sem data de nascimento nem localização exata.
- **Localização (preparada)**: no perfil público fica só o centro de uma área de geohash com 6 caracteres (cerca de 1,2 × 0,6 km). A posição exata não sai do aparelho. A distância aparece arredondada.
- **Mídias do chat**: a prioridade é a transferência direta (WebRTC). As fotos de perfil e os status vão para o Firebase Storage, porque precisam ficar disponíveis com o dono offline.

## Pendências conhecidas

- A idade no perfil é calculada no cadastro e não se atualiza no aniversário. Uma função agendada vai resolver isso na etapa 11.
- As regras aceitam qualquer idade de 18 a 100 no perfil, sem conferir se bate com a data de nascimento. Vou amarrar isso numa Cloud Function.
- Os textos de Termos de Uso e Política de Privacidade não existem ainda. A caixa de confirmação já está no cadastro, mas os textos precisam ser escritos (de preferência revisados por advogado) antes do lançamento.
- Os testes das regras ficam num pacote separado (`tests/rules`), para não misturar as dependências de teste do Node com as do app.
- O lint (`npx expo lint`) ainda não foi configurado.
- A tela de boas-vindas está sem a foto do protótipo, porque a foto não está no projeto. Dá para colocar uma imagem sua em `assets/`.

## Custos previstos (Firebase, plano Blaze)

- Etapa 1: o login Google não tem custo. O Firestore cobra cerca de US$ 0,06 a cada 100 mil leituras e US$ 0,18 a cada 100 mil gravações, com uma faixa grátis diária (50 mil leituras e 20 mil gravações). Com poucos milhares de usuários, a etapa 1 tende a ficar dentro da faixa grátis.
- Os custos maiores virão depois: o Storage (fotos de perfil e status), o servidor TURN das chamadas e da transferência P2P (pago por tráfego, de US$ 0,40 a 1 por GB nos serviços prontos) e as consultas de "perto".
- Confira os preços atuais na página do Firebase antes de decidir.
