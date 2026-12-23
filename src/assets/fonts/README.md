M PLUS Rounded 1c (Regular, Medium, Bold) for the Kawaii Soft theme on the phone.
iOS has no rounded Japanese font with a bold weight (Hiragino Maru Gothic ProN has one weight), so names and titles lost their bold.
Source: https://github.com/google/fonts/tree/main/ofl/mplusrounded1c — SIL Open Font License 1.1 (https://openfontlicense.org).

Zen Kaku Gothic New (Regular, Medium, Bold) for the Wa Modern theme on the phone: the design's font; iOS Hiragino Sans is wider and heavier, so names were cut much earlier.
Files: ios/BrekekePhone/Images.xcassets/ZenKakuGothicNew-*.dataset, registered in AppDelegate.swift (no project file entry).
Source: https://github.com/google/fonts/tree/main/ofl/zenkakugothicnew — SIL Open Font License 1.1 (https://openfontlicense.org).

Noto Sans JP (Regular, Medium, Bold), Latin letters only (784 characters, ~95 KB each), for the Brekeke theme on the phone: the design's font; iOS San Francisco is wider, so lines and widths differed from the boards. Japanese text falls back to Hiragino Sans.
Files: ios/BrekekePhone/Images.xcassets/NotoSansJP-*.dataset, registered in AppDelegate.swift. Made from the variable font with fontTools (instance wght 400/500/700, subset U+0020-024F, U+2000-206F, U+2190-21FF). Then a font patch points U+2026 at the Latin baseline dots, as in the design (the iPhone draws the cut end of a line without shaping); language JAN gets the centred dots back.
Source: https://github.com/google/fonts/tree/main/ofl/notosansjp — SIL Open Font License 1.1 (https://openfontlicense.org).

Android: the same 9 files are copied byte for byte to android/app/src/main/res/font/ (noto_sans_jp__, zen_kaku_gothic_new__, mplus_rounded_1c_*), with one family XML each (400/500/700), registered in MainApplication.kt under the names Noto Sans JP, Zen Kaku Gothic New and Rounded Mplus 1c (the `fontIos` tokens in themeStore.ts). Japanese text falls back to the system font. On Android 8.1 (API 27) weight 500 draws as Regular.
