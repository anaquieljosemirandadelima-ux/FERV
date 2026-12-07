# FERV
Aplicativo Android e Web, Expo/React Native/TypeScript + Firebase Auth e Firestore, com relay seguro V3.
Design oficial branco, amarelo e preto. Serviços gratuitos somente. Não alterar o plano Firebase Spark nem contratar APIs sem autorização.

## Desenvolvimento
```bash
npm ci
cp .env.example .env
npm run typecheck
npm test -- --runInBand
npm run export:web
npx expo prebuild --platform android --no-install
```
O login Google e o WebRTC nativo exigem build Android; Expo Go não substitui teste em aparelho. A configuração pública Android fica em config/firebase/android/google-services.json. Credenciais administrativas e chaves de assinatura não pertencem ao Git.

## Liberação
Consulte [etapas 01 a 10](docs/ETAPAS.md) e [critérios da fase 10](docs/ETAPA-10-LIBERACAO.md). O APK de produção exige o relay HTTPS ativo e assinatura permanente; testes simulados não substituem a validação em dois aparelhos. Não habilitar chat V3 ou worker de exclusão contra dados reais sem revisão e configuração autorizada.
