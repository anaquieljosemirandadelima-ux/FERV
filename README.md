# App Perto (nome provisório)

Aplicativo real (Android, iOS e web) feito a partir do protótipo aprovado no Claude Design.

**Tecnologia:** Expo SDK 58 + React Native 0.88 + TypeScript, Expo Router, Firebase JS SDK (Auth + Firestore).
Um único código para Android e iOS. Bibliotecas nativas (login Google, WebRTC) exigem *development build*: não rodam no Expo Go.

## Rodar

```bash
npm install
cp .env.example .env        # preencha com o app Web do seu projeto Firebase
npx expo start --web        # web: login Google pela janela do Firebase
npx expo run:android        # Android: precisa de google-services.json na raiz
npx expo run:ios            # iOS: precisa de GoogleService-Info.plist na raiz (Mac com Xcode)
```

No Console do Firebase: ative **Authentication > Google**, crie o **Firestore** e publique as regras:

```bash
npm i -g firebase-tools
firebase login && firebase use <id-do-projeto>
firebase deploy --only firestore:rules,firestore:indexes   # ambiente de testes; produção só com sua autorização
```

## Testes

```bash
npm test               # 22 testes de unidade e de componente (rodaram e passaram)
npm run typecheck      # TypeScript (sem erros)
npm run test:rules     # regras do Firestore no emulador (precisa de Java + firebase-tools; não rodou aqui)
```

## Telas de desenvolvimento

Só existem com `__DEV__` ligado (não vão para a versão final):
- `/dev/anexos`: painel de anexos do chat, com quadrados coloridos no lugar das fotos.
- `/dev/abas`: barra de abas.

Veja `docs/ETAPAS.md` para o andamento, decisões e custos.
