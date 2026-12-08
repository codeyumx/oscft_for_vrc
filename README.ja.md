# OSCFT for VRC

> **注意:** この日本語版は英語版の [README.md](README.md) より少し古い場合があります。最新の情報は英語版を確認してください。

[English](README.md)

*下の動画をクリックすると、アプリの全タブを 1 分で紹介するツアーが見られます。*

https://github.com/user-attachments/assets/7158369c-6314-4220-91da-abeecf7ef561

VRChat 向けのアイ／フェイストラッキング用ブリッジです。VRCFaceTracking (VRCFT) のトラッキングモジュールを改変なしで動かし、
そのデータを OSC で VRChat に送信します。モジュールは任意の `FaceBridge.Sdk` を使うことで、ユーザーへの通知を表示したり、
モジュールごとの設定を公開したりできます。

VRChat のほか、ChilloutVR（内蔵 OSC）や、VRChat と同じ方法で VRCFT のデータを受け取るアプリでも動作します:
BasisVR（HVR フェイストラッキング）、VRC Avatar Viewer、VRCFTnyan 経由の VNyan、VRCFTtoVMCP、vrcft-mapper、
VRCFTReceiver Mod 経由の Resonite。

VRChat Inc. とは無関係であり、同社の承認を受けたものではありません。FaceBridge はこのプロジェクトのコードネームです。クレート、
モジュール SDK、モジュールホスト、環境変数、データフォルダーはこの名前のままなので、既存のインストールやモジュールには影響しません。

クリーンルーム実装です: VRCFT のソースではなく、`spec/` 内の仕様（VRCFT の公開モジュールインターフェース、公開ドキュメント）
をもとに書かれています。

## 構成

```
crates/fb-tracking     unified tracking data model (88 expression shapes, eyes, head)
crates/fb-protocol     Rust side of the module IPC protocol (spec/ipc-protocol.md)
crates/fb-module-sdk   SDK for native (Rust, OSCFT-only) modules + example (spec/native-modules.md)
crates/fb-osc          OSC encoding, VRChat parameter mapping, avatar discovery (config files + OSCQuery)
crates/fb-mutate       tracking mutation: calibration, unified correctors, parameter adjustment, One Euro filter
crates/fb-core         engine: module install/storage, processes, claim arbitration, merge, notifications, settings
crates/facebridge-cli  headless CLI
apps/facebridge        Tauri v2 desktop app (src-tauri/ + static ui/, no Node)
dotnet/                VRCFaceTracking.SDK / VRCFaceTracking.Core compat assemblies, FaceBridge.Sdk,
                       FaceBridge.ModuleHost (one process per module), tests
spec/                  contracts: module-api, ipc-protocol, native-modules, engine-api, osc-output, mutation
test-modules/          real VRCFT module zips used by tests
```

```mermaid
flowchart LR
  subgraph Rust
    UI[Tauri app / CLI] --> Engine[fb-core Engine]
    Engine --> OSC[fb-osc] -->|UDP OSC| VRChat
    VRChat -->|OSCQuery / avatar change| OSC
  end
  Engine <-->|loopback TCP, spec/ipc-protocol.md| Host
  Engine <-->|loopback TCP, spec/ipc-protocol.md| Native
  subgraph "per .NET (VRCFT) module (.NET 10)"
    Host[FaceBridge.ModuleHost] --> Compat[VRCFaceTracking.* compat] --> Module[module DLL]
  end
  subgraph "per native module"
    Native[module executable, fb-module-sdk]
  end
```

## 必要なもの

- Rust stable。Windows: MSVC ツールチェーン（Visual Studio C++ ビルドツール + Windows SDK。Tauri には MSVC が必要）。Linux:
  Tauri のシステムライブラリ（WebKitGTK 4.1、GTK 3、libappindicator、librsvg）。
- `dotnet/` のビルドには .NET 10 SDK、.NET (VRCFT) モジュールの実行には .NET 10 ランタイムが必要です。ランタイムがシステム全体に
  インストールされていない場合は、`dotnetRoot`（設定ページまたは `config.json`）か環境変数 `DOTNET_ROOT` を設定してください。
  ネイティブモジュールにはどちらも不要です: ネイティブモジュールだけがインストールされている場合、モジュールホストは展開も起動もされません。

## ビルドと実行

```powershell
# Windows module host (framework-dependent) -> dotnet/artifacts/module-host/FaceBridge.ModuleHost.exe
powershell -File dotnet/publish.ps1

cargo build -p facebridge          # desktop app: target/debug/facebridge.exe
cargo build -p facebridge-cli      # headless:   target/debug/facebridge-cli.exe

facebridge-cli install test-modules/FrameEyeOSC_1.0.1-claim-with-packets.zip
facebridge-cli import-vrcft        # copy modules installed for VRCFaceTracking
facebridge-cli run
```

```sh
# Linux module host (framework-dependent, linux-x64) -> dotnet/artifacts/module-host/FaceBridge.ModuleHost
dotnet/publish.sh

cargo build -p facebridge          # desktop app: target/debug/facebridge
cargo build -p facebridge-cli      # headless:   target/debug/facebridge-cli
```

publish スクリプトは `FACEBRIDGE_DOTNET`、次にユーザーローカルの .NET 10 SDK（Windows では `%LOCALAPPDATA%\dotnet10`、
Linux では `~/.local/share/dotnet10`）、次に `PATH` 上の `dotnet` の順で使用します。`dotnet/global.json` は SDK 10.0.402 以降を要求します。

任意の GitHub Actions パイプライン `.github/workflows/release.yml` は同じことを GitHub 上で行います: `Cargo.toml` のバージョンと
一致する `v*` タグが push されたとき（または Actions → Release から手動で開始したとき）だけ実行され、Rust と .NET のテストを
実行し、すべてのアセットをビルドしてそのタグのドラフトリリースにアップロードします。

リリースアセット: `scripts/release.sh`（Linux。Windows ビルドには `cargo-xwin` を使用）は `dist/` に次を出力します:

| ファイル | 内容 |
| --- | --- |
| `OSCFT-for-VRC-<version>-windows-x64.exe`, `OSCFT-for-VRC-<version>-linux-x64` | モジュールホスト内蔵のアプリ（ほとんどの人はこれをダウンロード） |
| `OSCFT-for-VRC-<version>-windows-x64-no-module-host.exe`, `...-linux-x64-no-module-host` | アプリのみ |
| `module-host-win-x64.zip`, `module-host-linux-x64.zip` | モジュールホスト単体（アプリのみのビルドやカスタムホスト用） |

ホストは、コンパイル時に `FACEBRIDGE_BUNDLED_HOST_ZIP` に `module-host-<rid>.zip` を指定することで内蔵されます。アプリは
モジュールを初めて実行するときに、それを `<data folder>/bundled-module-host/` に展開します。`dotnet/publish.sh Release win-x64`
で Windows 用ホストをクロスパブリッシュできます。

インストーラー: `apps/facebridge/src-tauri` で `cargo tauri build` を実行すると、Windows では NSIS インストーラー、Linux では
`.deb` と AppImage がビルドされます（`target/release/bundle/`）。`FACEBRIDGE_BUNDLED_HOST_ZIP` なしではアプリのみが含まれます。
パブリッシュしたモジュールホストをインストール先の実行ファイルの隣の `module-host/` フォルダーに置くか、`moduleHost` でその場所を指定してください。

モジュールホストは、config の `moduleHost`、`FACEBRIDGE_MODULE_HOST`、`<exe dir>/module-host/`、内蔵ホスト、開発用出力
`dotnet/artifacts/module-host/` の順で検索されます。データは Windows では `%APPDATA%\FaceBridge`、Linux では
`~/.config/FaceBridge` に保存されます（`--data-dir` で変更可能）。

トラッキング設定（キャリブレーション、Unified 補正、パラメーター調整、データフィルター。`spec/mutation.md`）は、送信前の
すべてのフレームに適用されます。設定は `config.json`（`mutation`）に、学習したキャリブレーションは `calibration.json` に保存されます。
CLI からは: `facebridge-cli mutation show`、`mutation set '{"filter":{"enabled":true}}'`、`calibration show`、`calibration reset [Shape]`。

アプリの更新チェック（設定ページ。既定でオン、データフォルダーの `app-settings.json` に保存）: 起動時と 6 時間ごとに、アプリは
GitHub に OSCFT for VRC の最新リリースを問い合わせ、実行中のビルドより新しい場合は左上のバージョン表示の横に「Update」バッジを
表示します。クリックするとリリースページが開きます。

モジュールの更新チェック（設定ページ。既定でオン、データフォルダーの `app-settings.json` に保存、アプリの更新チェックとは独立）:
`module.json` の `DownloadUrl` または `ModulePageUrl` が GitHub リポジトリか GitLab プロジェクト（gitlab.com、またはホスト名が
`gitlab.` で始まるセルフホストの GitLab）を指している各モジュールについて、起動時、インストール後、6 時間ごとに最新リリース
（`UpdateFile` がある場合は GitHub リポジトリ内のそのファイルに記載されたバージョン）を問い合わせ、モジュールの `Version` より
新しいバージョンであればモジュールのカードに「Update available」を表示します。このチェックは GitHub とそれらの GitLab ホストにのみ
接続し、モジュール作者が運営するサーバーには接続しません。

## テスト

```powershell
cargo test --workspace
dotnet test dotnet/FaceBridge.slnx
```

実モジュールのテストは `test-modules/*.zip` とパブリッシュ済みのモジュールホストを使用します。ホストの exe がない場合はスキップされます。

## モジュールについてユーザーに見えるもの

モジュールページの各モジュールカードには、折りたたみ可能な **モジュール設定** セクションがあります。まず FaceBridge がすべての
モジュールに提供するオプション（*このモジュールからの通知を許可*: 既定でオン、*クレーム前にトラッキングデータを待つ*: 秒単位の
タイムアウト付き、既定でオン／10 秒。どちらもモジュールごとに `config.json` に保存）、その下に区切り線を挟んで、モジュール自身が
宣言したフォーム（ある場合）が表示されます。

モジュールは優先順位の順に 1 つずつ起動し、`Init` でアイ／フェイストラッキングをクレームします。モジュールによってはヘッドセットが
何も送信していないのにクレームするものがあり、そうすると実際にヘッドセットがデータを送っている優先順位の低いモジュールがブロック
されてしまいます。そのため、モジュールの起動中は、何かをクレームしたモジュールは、クレームした部位ごとにタイムアウト内でライブデータ
（異なる 2 つのフレーム）を示す必要があり、それまで次のモジュールは起動されません。データのない部位はプールに戻され、その部位に
対応する次のモジュールに提供されます（残りがなければ状態は *データなし*）。それを引き受けられる後続のモジュールがない場合は、
クレームは維持されます。これは起動時のみ行われます: 後で送信を止めたモジュール（ヘッドセットを外した場合など）はクレームを維持し、
*モジュールを再起動* でこの手順が再度実行されます。証明なしでクレームする以前の動作にするには、このオプションをオフにしてください。

ポップアップ（右下、フェードイン／フェードアウト、全ページ共通）には、モジュールの通知、`Error`/`Critical` のログエントリ
（1 行目のみ。全文は出力に残ります）、失敗したモジュールが表示されます。通常の通知は情報提供のためのもので、ポップアップするだけです。
*メッセージ*（モジュールが意図的に送る別の種類）は、閉じるまでホームページにも残ります。各モジュールは最大 20 件まで保持し
（古いものから削除）、リストはスクロールでき、*すべて閉じる* で消去できます。モジュールの通知をオフにすると、その通知、メッセージ、
エラーログは出力ログにのみ送られます。失敗は常に表示されます。これは改変されていない VRCFaceTracking モジュールでも機能します:
エラーログがポップアップし、VRCFT の通知（`EventId 7400`）は情報提供の FaceBridge 通知になります。

## モジュール作者向け: FaceBridge.Sdk

`FaceBridge.Sdk` を参照し、モジュールの zip に `FaceBridge.Sdk.dll` を同梱してください。依存先は
`Microsoft.Extensions.Logging.Abstractions` だけなので、同じビルドが VRCFaceTracking でも読み込めます。その場合、通知は
`EventId(7400, "VRCFT.UserNotification")` のログエントリになり、設定はモジュールの隣の JSON ファイルにフォールバックし、
テキストフィールドは表示されず、ボタンは動作しません。

### 設定ページ

モジュールは、**モジュール設定** パネル内の自分のセクションを、以下のフィールドから追加した順に構築します:

| メソッド | 表示 | 値 |
| --- | --- | --- |
| `AddBool(key, label, default)` | トグルスイッチ | `GetBool`。機能のオン／オフ用 |
| `AddInt` / `AddFloat(key, label, default, min, max[, step])` | 数値ボックス。上下限が両方設定されていればスライダーも表示 | `GetInt` / `GetFloat`（範囲内に制限） |
| `AddString(key, label, default)` | テキスト入力 | `GetString` |
| `AddChoice(key, label, default, options)` | ドロップダウン | `GetString`（選択肢の値） |
| `AddText(key, label, text)` | 読み取り専用テキスト（複数行） | モジュールが `SetText` でいつでも変更可能。保存されず、ユーザーは編集できません |
| `AddButton(key, label, onPressed)` | ボタン | なし。`onPressed` は FaceBridge がユーザーの未保存の編集を保存した後、スレッドプールのスレッドで実行されます |

どのメソッドも任意の `description`（フィールドの下に表示）を受け取ります。すべてのフィールドを追加したら `Declare()` を一度呼び、
さらに追加した後にも再度呼んでください。`Changed` はユーザーが新しい値を保存したときに発生し、`Set(key, value)` でモジュール側から
値を変更できます。古い FaceBridge が知らないフィールドの種類は、拒否されずにスキップされます。

```csharp
using FaceBridge.Sdk;

private readonly ModuleSettings _settings = new ModuleSettings()
    .AddBool("smoothing", "Smooth the eye data", true)
    .AddFloat("gain", "Gain", 1f, min: 0f, max: 2f, step: 0.05f, description: "Scales every expression.")
    .AddString("address", "Headset address", "", description: "Leave empty to search automatically.")
    .AddText("status", "Status", "Not connected");

public override (bool, bool) Initialize(bool eye, bool expression)
{
    _settings.AddButton("reconnect", "Reconnect now", Reconnect);
    _settings.Declare();                            // shows the module's fields in its settings panel
    _settings.Changed += (_, e) => Logger.LogInformation("{Key} changed", e.Key);
    ...
}

private void Reconnect()
{
    _settings.SetText("status", $"Connecting to {_settings.GetString("address")}\u2026");
    ...
}
```

### 通知とメッセージ

`UserNotifications.Show(Logger, level, message)` は、自動的に消える情報ポップアップを表示します。
`UserNotifications.ShowMessage(Logger, level, message, key)` はポップアップを表示し、さらにユーザーが閉じるまでメッセージを
ホームページに残します。同じ `key` の新しいメッセージは古いものを置き換え、`UserNotifications.ClearMessage(key)` で削除できます
（例えば問題が解決したとき）。ユーザーがログを読んでくれることを期待するのではなく、ユーザーの対応が必要なことにはメッセージを
使ってください。ユーザーはモジュールの設定パネルでそのモジュールの通知をオフにできます。

```csharp
UserNotifications.Show(Logger, LogLevel.Information, "Connected to the headset.");
UserNotifications.ShowMessage(Logger, LogLevel.Warning, "No headset answered yet. Is tracking switched on?", key: "no-headset");
// later, once data arrives:
UserNotifications.ClearMessage("no-headset");
```

`FaceBridgeEnvironment.IsFaceBridge` で、モジュールはどのホストで動作しているかを知ることができます。

更新通知を受け取るには、バージョン（`v1.2.0` または `1.2.0`）でタグ付けした GitHub または GitLab のリリースを公開し、
`module.json` の `DownloadUrl` または `ModulePageUrl` にリポジトリを設定してください（GitLab のサブグループも使えます。例:
`https://gitlab.com/group/subgroup/project`）。

あるいは（例えば 1 つのモノレポから複数のモジュールをリリースする場合）、その GitHub リポジトリ内の JSON ファイルにバージョンを
記載し、`UpdateFile` でそのファイルを指定することもできます。これはリリースチェックの代わりになります:

```json
{
  "Version": "1.0.0",
  "DownloadUrl": "https://github.com/me/pico-monorepo/releases/latest/download/pico.zip",
  "UpdateFile": "versions.json",
  "UpdateVersionField": "moduleVersion"
}
```

```json
{ "moduleVersion": "1.0.1", "appVersion": "1.0.1" }
```

- `UpdateFile`: `DownloadUrl`（なければ `ModulePageUrl`）が指す GitHub リポジトリ内のファイルのパスで、デフォルトブランチから
  読み込まれます。パスの各セグメントは ASCII 英字、数字、`.`、`_`、`-` のみです。GitLab プロジェクトでは無視されます。
- `UpdateVersionField`（既定値 `version`）: バージョンを格納するキー。ドットでネストしたオブジェクトを参照できます
  （`modules.pico.version`）。キーは ASCII 英字、数字、`_`、`-` のみです。
- `UpdateFile` または `UpdateVersionField` が無効な場合は、リリースチェックにフォールバックします。
- ファイルは 64 KiB 以下の JSON オブジェクトで、値は 1〜4 個のドット区切りの数値（各 9 桁以下、先頭のゼロなし）からなる文字列で
  なければなりません。先頭に `v` を付けても構いません: `"1.0.1"`、`"v2.10"`、`"1.0.0.0"`。それ以外（数値型、空白、`-beta` などの
  接尾辞、キーの欠落）は拒否され、更新なしとして扱われます。
- 「View release」はリポジトリの最新リリースを開きます。

## モジュール作者向け: ネイティブモジュール (Rust)

ネイティブモジュールは DLL ではなく独立したプログラムです: `module.json` で `"Executable": "my_module"` と指定し
（Windows では `my_module.exe` があればそちらが優先されます）、プログラムは `crates/fb-module-sdk` を通じて IPC プロトコルで
通信します。.NET モジュールと同じ Unified Expressions のフレーム、設定フォーム、通知を送信できますが、動作するのは OSCFT のみで、
VRCFaceTracking では動きません。仕様: `spec/native-modules.md`、サンプル:
`crates/fb-module-sdk/examples/demo_module.rs`
（`cargo build --release -p fb-module-sdk --example demo_module`）。

## ライセンス

Apache-2.0。`LICENSE` を参照してください。`test-modules/` 内のモジュールの zip はそれぞれの作者に帰属します。`test-modules/THIRD-PARTY-NOTICES.md` を参照してください。
