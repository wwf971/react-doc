---
title: 移行の全体像
description: データ項目から生成した図を、パスで切り替えて見る
language: ja
---

移行元と移行先のデータベース、移行ツール、4 つの計画・レポートの関係です。カードをクリックするとその中へズームし、上のパスで戻れます。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: explorer
param:
  category: example
  height: 720
```

## 順に見る

全体像から ER 図、テーブルの対応、列の対応、取込順番へと順にたどります。上段の状態をクリックするか、再生ボタンで動きを確認できます。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: tour
param:
  category: example
  height: 660
  stateList:
    - { id: overview, name: 全体像, scene: /overview, description: データベース・ツール・3 つのレポート }
    - { id: source, name: 移行元, scene: /overview/pw, description: 移行元の ER 図 }
    - { id: mapping, name: スキーマ対応, scene: /overview/mapping, description: 両方の ER 図とテーブルの対応 }
    - { id: table, name: テーブルの対応, scene: /overview/mapping/new_property--new_estate, description: 物件テーブルの列の対応 }
    - { id: row, name: 列の対応, scene: /overview/mapping/new_property--new_estate/new_status, description: 掲載状況が状況になるまで }
    - { id: plan, name: 移行計画, scene: /overview/plan, item: order, description: 計画の中の取込順番まで移動する }
    - { id: order, name: 取込順番, scene: /overview/plan/order, description: Lookup からテーブルの順番を決める }
```

## 実データ

同じ図を実データのカテゴリ（`/real`）で表示します。いまは物件テーブルの一部だけで、値はマッピング表の画面から読み取った未確認のものです。

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w5k6yqs13fx
mode: explorer
param:
  category: real
  path: /overview/mapping/bukken--new_bukken
  height: 460
```
