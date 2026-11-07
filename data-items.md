---
title: データ項目
description: 図のもとになるデータ項目を見て、編集する
language: ja
---

図はすべてフロントエンドオブジェクトのデータ項目から生成します。パスの最初のフォルダがカテゴリです。`/example` は図の説明用に簡略化したデータ、`/real` は実データです。どちらも同じ種類の項目を持ちます。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: items
```

## テーブル

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: edit-table
param:
  item: /example/schema/pw/table/new_property
```

## 選択肢

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: edit-choice
param:
  item: /example/schema/pw/choice/new_listingstatus
```

## テーブルの対応

列どうしを線で結ぶと列の対応が増えます。線を削除するとその列の対応も消えます。Abandon に結ぶと破棄になります。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: edit-mapping-table
param:
  item: /example/mapping/table/new_property--new_estate
```

## 列の対応

1 つの列がどの処理を通るかを、操作ノードの連なりとして編集します。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: edit-mapping-column
param:
  item: /example/mapping/column/new_property--new_estate/new_location
```

## 選択肢の対応

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: edit-mapping-choice
param:
  item: /example/mapping/choice/new_listingstatus--new_status
```
