// 広告（AdMob）。アプリ版（Capacitor）でだけ動く。ブラウザ版は全部 no-op。
//
// 方針:
//  - 出すのは画面下のバナーだけ（インタースティシャルなし）。
//  - バナーは盤・数字パッドに重ならないよう、アプリ全体の下に「バナーの高さ＋セーフエリア」の余白を取る
//    （styles/ads.css。読み込み前から枠を確保して、広告が出ても画面が跳ねない）。
//  - 同意（UMP）→ ATT → SDK 初期化の順。同意が得られない・読み込み失敗でもゲームは止まらない。
//  - 開発中は Google のテスト用 ID。本番 ID は .env.app.local（VITE_ADMOB_BANNER_IOS）か
//    Codemagic の環境変数。git には入れない。

import { isNativeApp, nativePlatform } from './platform';

/** Google 公式のテスト用 ID（誰でも使ってよい。本番 ID と混ぜない）。 */
const TEST_BANNER = {
  ios: 'ca-app-pub-3940256099942544/2435281174',
  android: 'ca-app-pub-3940256099942544/9214589741',
};

const env = import.meta.env as Record<string, string | undefined>;
const BANNER_ID: string =
  (nativePlatform === 'ios' ? env.VITE_ADMOB_BANNER_IOS : env.VITE_ADMOB_BANNER_ANDROID) ||
  (nativePlatform === 'ios' ? TEST_BANNER.ios : TEST_BANNER.android);
const IS_TEST_ID = BANNER_ID.startsWith('ca-app-pub-3940256099942544/');

/** 広告が読み込まれる前に確保しておく高さ（px）。実際の高さが分かったら差し替える。 */
const RESERVED_HEIGHT = 60;

let starting: Promise<void> | null = null;

// UMP が「プライバシー設定（同意の取り消し）への入口を出せ」と言っているか。
// 取れない・日本など不要の地域では false のまま（= 設定にボタンを出さない）。
let privacyRequired = false;
/** 設定シートが「広告とプライバシーの設定」を出すか決めるのに使う。 */
export const isPrivacyOptionsRequired = (): boolean => privacyRequired;

function setBannerHeight(px: number): void {
  document.documentElement.style.setProperty('--ad-h', `${Math.max(0, Math.round(px))}px`);
}

/** 起動時に 1 度呼ぶ。余白を先に確保し、同意 → ATT → 初期化 → バナー表示。何が失敗しても例外は外に出さない。 */
export function initAds(): Promise<void> {
  if (!isNativeApp) return Promise.resolve();
  // 余白は広告の準備を待たずに（最初の描画の前に）確保する
  document.documentElement.classList.add('has-ads');
  setBannerHeight(RESERVED_HEIGHT);
  starting ??= (async () => {
    try {
      await new Promise((r) => window.setTimeout(r, 1500)); // UI が出てから少し待つ
      const { AdMob, AdmobConsentStatus, BannerAdSize, BannerAdPosition, BannerAdPluginEvents } = await import('@capacitor-community/admob');

      // 1. UMP（同意）。EEA・英国などでだけフォームが出る。
      let info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
        info = await AdMob.showConsentForm();
      }

      privacyRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';

      // 2. ATT（iOS）。まだ聞いていないときだけ。拒否されても広告は出せる（非パーソナライズ）。
      if (nativePlatform === 'ios') {
        const { status } = await AdMob.trackingAuthorizationStatus();
        if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      }

      if (!info.canRequestAds) return;
      await AdMob.initialize();

      // 3. バナー。実際の高さが分かったら余白を合わせる（大きく変わらないので跳ねない）。
      await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (size) => {
        if (size.height > 0) setBannerHeight(size.height);
      });
      await AdMob.showBanner({
        adId: BANNER_ID,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: IS_TEST_ID,
      });
    } catch {
      /* 広告まわりの失敗でゲームを止めない（余白はそのまま） */
    }
  })();
  return starting;
}

/** 設定の「プライバシー設定」から呼ぶ（UMP で必要な場合のみ有効）。 */
export async function openPrivacyOptions(): Promise<void> {
  if (!isNativeApp) return;
  try {
    const { AdMob } = await import('@capacitor-community/admob');
    await AdMob.showPrivacyOptionsForm();
    const info = await AdMob.requestConsentInfo();
    privacyRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
  } catch {
    /* 無視 */
  }
}
