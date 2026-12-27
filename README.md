# chungyuluo.com

駱忠宇（Chung-Yu Luo）的個人技術部落格原始碼。用 [Astro](https://astro.build/) 建置，發布在 GitHub Pages。

## 寫一篇文章

文章放在 `src/content/blog/`，一篇一個 `.md`（或 `.mdx`）。開頭欄位缺一個，建置就會失敗：

```yaml
---
title: 標題
description: 一兩句摘要（搜尋結果與分享卡片會用）
pubDate: 2027-01-20
draft: false        # true＝不出現在網站上
tags: [Copilot Studio, 維運]
# updatedDate: 2027-02-01   # 選填
# heroImage: ./cover.png    # 選填：封面圖，顯示在文章最上面，也當分享圖
# shareImage: ./share.png   # 選填：只給分享連結用的小圖（jpg／png，1200×630），不顯示在文章裡；優先於 heroImage
# series: life              # 選填：trunk 或 life
# icon: album               # 選填：這篇的開頭圖，代號見 src/components/icons.ts；每篇一張、不能和別篇重複
---
```

## 發布前檢查

```sh
npm ci
npm run verify
```

依序跑：去敏掃描、型別與欄位檢查、建置、站內連結、手機與桌機版面（360／390／1280px 不會左右捲、圖片載得出來、主控台沒有錯誤）。

- 去敏掃描擋私有網段、本機使用者路徑、權杖格式、私人信箱、手機號碼，以及帶 EXIF 的圖片。個別禁字不放在這個 repo。
- 推送前也會掃：`git config core.hooksPath .githooks`。

## 發布

`main` 只能經 PR 合併，PR 要先通過「發布前檢查」。合併後自動部署到 GitHub Pages。

### AI 助手準備的分支

GitHub 不讓人核准自己開的 PR。AI 助手用我的帳號推上來的分支，改由專用的 GitHub App 代開 PR，我只要按核准：

```sh
gh workflow run app-pr.yml -f branch=<分支名> -f sha=<該分支目前的提交>
```

App 會把同一個提交推成 `app/<分支名>` 並開 PR；核准後自動以 rebase 合併。動到 `.github/` 的分支不走這條路，由我自己開 PR。
