# 館しごと

学芸員・文化財・ミュージアム求人を、締切、地域、館種、雇用形態、専門業務から探す公開求人札です。

<https://kan-shigoto.yhay81.com>

応募書類や個人情報を預からず、比較に必要な固定項目から元のHTTPS募集要項へ案内します。

## Development

```powershell
npm ci
npx wrangler d1 migrations apply kan-shigoto --local
npm run dev
```

## Verification

```powershell
npm run release:check
npm run check
npm test
npm run build
```
