# Security

脆弱性は公開Issueへ詳細を書かず、GitHubのSecurity Advisoryから報告してください。

- 編集鍵はURL fragmentだけに渡し、D1にはSHA-256 hashを保存
- 掲載元は公開HTTPS URLだけ
- 同一オリジンJSON、body上限、厳密な入力形状
- 独立した3件の報告で自動非表示
- strict CSPと機微権限の拒否
