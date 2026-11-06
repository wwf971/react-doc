---
title: カード図アニメーションのサンプル
description: カード図のアニメーションの基本を示す、手書きのサンプル
language: ja
---

カード図アニメーションの基本的な動きを示すサンプルです。図はこのページ専用に手書きしたもので、データ項目には基づいていません。件数や列名も説明用です。実際の移行の図は「移行の全体像」を見てください。

各図の上段が状態です。状態をクリックするとその状態を表示し、再生ボタンや状態の間の線で動きを確認できます。ブロック右上のボタンで、表示中の図を PNG / SVG としてコピー・保存できます。

## サンプル 1: カードと線が順に現れる

<!--renderComp=MigrationAnimation,scene=overview,height=380,title=サンプル 1-->
```text
A scene of the migration: overview
```

## サンプル 2: 行どうしを操作ノードでつなぐ

物件テーブルを例に、列ごとの処理をノードとして示します。

<!--renderComp=MigrationAnimation,scene=mapping,height=560,title=サンプル 2-->
```text
A scene of the migration: mapping
```

## サンプル 3: 行をまとめてバッチにする

<!--renderComp=MigrationAnimation,scene=batch,height=520,title=サンプル 3-->
```text
A scene of the migration: batch
```
