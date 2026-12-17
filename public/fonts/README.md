# Hebrew fonts

Picked from the Open Siddur Project's list of open-source Hebrew fonts
(<https://opensiddur.org/help/fonts/>). The files were taken from its font pack,
<https://github.com/aharonium/fonts>. Each folder has the font's licence.

| Folder | Font | Licence | Files |
|---|---|---|---|
| `ezra-sil` | Ezra SIL SR, by SIL International | SIL OFL 1.1 (Reserved Font Names "SIL", "Ezra") | Original TTF, unmodified |
| `shlomo` | Shlomo, by Shlomo Orbach (based on Ezra SIL SR) | SIL OFL 1.1 (Reserved Font Names "SIL", "Ezra", "Shlomo") | Original TTFs, unmodified |
| `taamey-frank` | Taamey Frank CLM, by Yoram Gnat (Culmus) | GPL 2 with font exception | Subset WOFF2 |
| `taamey-ashkenaz` | Taamey Ashkenaz, by Yoram Gnat (Culmus) | GPL 2 with font exception | Subset WOFF2 |
| `keter-yg` | Keter YG, by Yoram Gnat (Culmus) | GPL 2 (layout: MIT/X11) | Subset WOFF2 |
| `hadassah` | Hadassah, by Sofer Books (from Culmus' Hadasim CLM) | GPL 2 with font exception | Subset WOFF2 |
| `taamey-david` | Taamey David CLM, by Yoram Gnat (Culmus) | GPL 2 with font exception | Subset WOFF2 |

The OFL fonts are served as the original files. Their licence reserves their
names, so a subset or converted copy would have to be renamed.

The GPL fonts are subset to the Hebrew block, Hebrew presentation forms, basic
Latin, and general punctuation. They are also converted to WOFF2 with
fontTools (`pyftsubset --flavor=woff2 --layout-features='*'`). Their glyphs and
mark positioning are otherwise unchanged. The originals are in the font pack
linked above.
