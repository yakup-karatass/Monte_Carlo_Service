// Turkish: simulation notes (RunResult.warnings, via tNote), data notes and the bundled snapshot
// series labels and caveats (app/public/data/snapshot-*.json).
export const TR_DATA: Record<string, string> = {
  // Simulation notes (i18n/notes.ts)
  "Historical replay was not run: {data} covers {years} years ({months} months), shorter than the {horizon}-year horizon.":
    "Tarihsel tekrar çalıştırılmadı: {data} {years} yılı ({months} ay) kapsıyor; bu, {horizon} yıllık süreden kısa.",
  "Historical replay: {n} overlapping {years}-year windows of {data}, one per start month. Neighbouring windows share almost all their months, so the shares are a stress test of past sequences, not probabilities, and have no confidence intervals.":
    "Tarihsel tekrar: {data} içinden, her başlangıç ayı için bir tane olmak üzere {n} örtüşen {years} yıllık pencere. Komşu pencereler aylarının neredeyse tamamını paylaşır; bu yüzden paylar olasılık değil, geçmiş dizilerin stres testidir ve güven aralıkları yoktur.",
  "Lognormal parameters are estimated from {data} ({start} to {end}); past averages are uncertain and are not covered by the intervals.":
    "Lognormal parametreler {data} verisinden ({start} – {end}) tahmin edilir; geçmiş ortalamalar belirsizdir ve aralıklar bunu kapsamaz.",
  "Lognormal model: inflation is taken out at the data's average rate ({pct} a year), not month by month, so the link between inflation and returns is not modelled.":
    "Lognormal model: enflasyon ay ay değil, verinin ortalama oranıyla (yılda {pct}) düşülür; bu yüzden enflasyon ile getiriler arasındaki bağ modellenmez.",
  "No inflation rate was given; {pct} a year is assumed for real values.": "Enflasyon oranı girilmedi; reel değerler için yılda {pct} varsayılıyor.",
  "{data} has no inflation series; a constant {pct} a year is used to deflate returns.": "{data} için enflasyon serisi yok; getirileri arındırmak için yılda sabit {pct} kullanılıyor.",
  "Bootstrap mean block length: {months} months (automatic: Politis & White 2004 with the Patton, Politis & White 2009 correction).":
    "Bootstrap ortalama blok uzunluğu: {months} ay (otomatik: Politis & White 2004, Patton, Politis & White 2009 düzeltmesiyle).",
  "Bootstrap mean block length: {months} months (fixed fallback; automatic selection failed for this data).":
    "Bootstrap ortalama blok uzunluğu: {months} ay (sabit yedek değer; bu veri için otomatik seçim başarısız oldu).",
  "Bootstrap mean block length: {months} months (fixed).": "Bootstrap ortalama blok uzunluğu: {months} ay (sabit).",

  // Data notes (components/DataNotes.tsx)
  "{assets}: the license allows development and testing, not a commercial release. Treat results from this series as a demonstration.":
    "{assets}: lisans geliştirme ve teste izin verir, ticari kullanıma izin vermez. Bu serinin sonuçlarını bir gösterim olarak değerlendirin.",
  "{assets}: the license allows development and testing, not a commercial release. Treat results from these series as a demonstration.":
    "{assets}: lisans geliştirme ve teste izin verir, ticari kullanıma izin vermez. Bu serilerin sonuçlarını bir gösterim olarak değerlendirin.",
  "development-only": "yalnızca geliştirme",
  "cleared for release": "yayına uygun",
  "release status not recorded": "yayın durumu kayıtlı değil",

  // Snapshot series labels
  "US 10-year Treasury (total return from yields; proxy before 1962)": "ABD 10 yıllık Hazine (getirilerden toplam getiri; 1962 öncesi vekil seri)",
  "US 10-year Treasury (total return, derived from month-end yields)": "ABD 10 yıllık Hazine (toplam getiri, ay sonu getirilerinden türetildi)",
  "US 10-year Treasury (total return, derived from yields)": "ABD 10 yıllık Hazine (toplam getiri, getirilerden türetildi)",
  "US cash (1-month T-bill returns, since 1926)": "ABD nakit (1 aylık Hazine bonosu getirileri, 1926'dan beri)",
  "US cash (3-month T-bills)": "ABD nakit (3 aylık Hazine bonoları)",
  "US cash (3-month T-bills, month-end rate)": "ABD nakit (3 aylık Hazine bonoları, ay sonu oranı)",
  "US equities (S&P 500 total return, derived)": "ABD hisseleri (S&P 500 toplam getiri, türetilmiş)",
  "US equities (total US stock market, month-end total return)": "ABD hisseleri (toplam ABD hisse piyasası, ay sonu toplam getiri)",
  "US equities (total US stock market, month-end total return, since 1926)": "ABD hisseleri (toplam ABD hisse piyasası, ay sonu toplam getiri, 1926'dan beri)",

  // Snapshot caveats
  "1-month T-bill returns (Ibbotson Associates, then ICE BofA index), not 3-month bills.":
    "1 aylık Hazine bonosu getirileri (önce Ibbotson Associates, sonra ICE BofA endeksi); 3 aylık bonolar değil.",
  "Averaging adds lag-1 autocorrelation of about 0.2 that real month-end returns do not have.":
    "Ortalama almak, gerçek ay sonu getirilerinde olmayan yaklaşık 0,2'lik birinci gecikme otokorelasyonu ekler.",
  "Before 1962 bond returns come from yearly long-term bond yields spread over the months, so month-to-month bond risk before 1962 is strongly understated. Use this series for long-run replay, not to estimate bond volatility.":
    "1962 öncesi tahvil getirileri, aylara yayılmış yıllık uzun vadeli tahvil getirilerinden gelir; bu yüzden 1962 öncesi aydan aya tahvil riski olduğundan çok daha düşük görünür. Bu seri uzun dönem tekrar için uygundur, tahvil oynaklığını tahmin etmek için değil.",
  "Built from monthly AVERAGE prices, not month-end prices. This smooths the series: monthly volatility is about 12% a year here versus about 15% from month-end data, and October 1987 shows about -12% instead of about -22%. Risk measured from this series is likely understated.":
    "Ay sonu fiyatlarından değil, aylık ORTALAMA fiyatlardan oluşturuldu. Bu, seriyi yumuşatır: oynaklık burada yılda yaklaşık %12, ay sonu verisinde ise yaklaşık %15'tir; Ekim 1987 yaklaşık -%22 yerine yaklaşık -%12 görünür. Bu seriden ölçülen risk muhtemelen olduğundan düşüktür.",
  "Derived from monthly AVERAGE yields, not month-end yields. This smooths returns (lag-1 autocorrelation about 0.3), so bond risk measured from this series is likely understated.":
    "Ay sonu getirilerinden değil, aylık ORTALAMA getirilerden türetildi. Bu, getirileri yumuşatır (birinci gecikme otokorelasyonu yaklaşık 0,3); bu yüzden bu seriden ölçülen tahvil riski muhtemelen olduğundan düşüktür.",
  "Derived from yields with a bond-pricing formula, not from prices of traded bonds. Month-end 10-year yields start in 1962, so this snapshot starts in 1962.":
    "İşlem gören tahvillerin fiyatlarından değil, getirilerden bir tahvil fiyatlama formülüyle türetildi. Ay sonu 10 yıllık getiriler 1962'de başladığı için bu anlık görüntü 1962'de başlar.",
  "Monthly average discount rate; slightly below the investment yield.": "Aylık ortalama iskonto oranı; yatırım getirisinin biraz altındadır.",
  "Return from the T-bill rate known at the start of each month; the bill's own price changes are not modelled.":
    "Getiri, her ayın başında bilinen Hazine bonosu oranından gelir; bononun kendi fiyat değişimleri modellenmez.",
  "The snapshot ends in September 2025 because the CPI for October 2025 was not published (2025 US federal government shutdown); the gap is not filled.":
    "Anlık görüntü Eylül 2025'te biter, çünkü Ekim 2025 TÜFE verisi yayımlanmadı (2025 ABD federal hükümetinin kapanması); bu boşluk doldurulmadı.",
  "This is the whole US stock market (CRSP value-weighted), not the S&P 500. The two are close but not identical.":
    "Bu, S&P 500 değil, ABD hisse piyasasının tamamıdır (CRSP, piyasa değeri ağırlıklı). İkisi birbirine yakın ama aynı değildir.",
};
