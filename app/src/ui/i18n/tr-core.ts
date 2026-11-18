// Turkish: app shell, result sentences, explanations, charts and the results page.
export const TR_CORE: Record<string, string> = {
  // App shell
  "Skip to content": "İçeriğe geç",
  RiskLens: "RiskLens",
  "Close menu": "Menüyü kapat",
  "Open menu": "Menüyü aç",
  Main: "Ana menü",
  "Educational simulation. Not investment advice. Everything runs in your browser; nothing you enter is sent anywhere.":
    "Eğitim amaçlı simülasyon. Yatırım tavsiyesi değildir. Her şey tarayıcınızda çalışır; girdiğiniz hiçbir bilgi bir yere gönderilmez.",
  Language: "Dil",
  "About and disclaimer": "Hakkında ve yasal uyarı",
  Plan: "Plan",
  Results: "Sonuçlar",
  Saved: "Kayıtlı",
  Methodology: "Yöntem",
  Validation: "Doğrulama",
  About: "Hakkında",
  "RiskLens: see the range of outcomes before you invest": "RiskLens: yatırım yapmadan önce olası sonuçların aralığını görün",
  "Plan a simulation | RiskLens": "Simülasyon planla | RiskLens",
  "Results | RiskLens": "Sonuçlar | RiskLens",
  "Saved scenarios | RiskLens": "Kayıtlı senaryolar | RiskLens",
  "Methodology | RiskLens": "Yöntem | RiskLens",
  "Validation | RiskLens": "Doğrulama | RiskLens",
  "About and disclaimer | RiskLens": "Hakkında ve yasal uyarı | RiskLens",
  "Page not found | RiskLens": "Sayfa bulunamadı | RiskLens",
  "Switch to dark theme": "Koyu temaya geç",
  "Switch to light theme": "Açık temaya geç",

  // Shared constants
  "Educational simulation. Results are hypothetical and depend on the assumptions shown. This is not investment advice.":
    "Eğitim amaçlı simülasyon. Sonuçlar varsayımsaldır ve gösterilen varsayımlara bağlıdır. Bu bir yatırım tavsiyesi değildir.",
  "This range covers simulation error only. It does not cover whether the model or your assumptions are right.":
    "Bu aralık yalnızca simülasyon hatasını kapsar. Modelin ya da varsayımlarınızın doğru olup olmadığını kapsamaz.",
  "Lognormal model": "Lognormal model",
  "Student-t model": "Student-t modeli",
  "Historical bootstrap": "Tarihsel bootstrap",
  "Historical replay": "Tarihsel tekrar",
  "Smooth random returns from the average and volatility. Tends to understate extreme months.":
    "Ortalama getiri ve oynaklıktan üretilen düzgün rastgele getiriler. Aşırı ayları olduğundan az gösterme eğilimindedir.",
  "Fat tails: big moves, up and down, happen more often than in the lognormal model. Same average and volatility.":
    "Kalın kuyruklar: yukarı ve aşağı büyük hareketler lognormal modele göre daha sık görülür. Ortalama ve oynaklık aynıdır.",
  "Replays blocks of real past months in random order. Cannot produce anything worse than the history it has.":
    "Gerçek geçmiş aylardan bloklar rastgele sırayla yeniden oynatılır. Elindeki geçmişten daha kötüsünü üretemez.",
  "Your plan run through every real past period of the same length, in the order it happened. A stress test, not a probability.":
    "Planınız, aynı uzunluktaki her gerçek geçmiş dönemden, yaşandığı sırayla geçirilir. Bu bir olasılık değil, stres testidir.",
  "simulated futures": "simüle edilen gelecek",
  "simulated future": "simüle edilen gelecek",
  "past periods": "geçmiş dönem",
  "past period": "geçmiş dönem",
  "Student-t": "Student-t",

  // Result sentences (wording.ts)
  "below {pct}": "{pct} altında",
  "between {lo} and {hi}": "{lo} ile {hi} arasında",
  "of simulated paths reach {goal} within {years} year, under these assumptions.":
    "oranında, simüle edilen yollar {years} yıl içinde {goal} hedefine ulaşıyor (bu varsayımlar altında).",
  "of simulated paths reach {goal} within {years} years, under these assumptions.":
    "oranında, simüle edilen yollar {years} yıl içinde {goal} hedefine ulaşıyor (bu varsayımlar altında).",
  "So far, the simulation puts this {range}.": "Simülasyon şimdilik bunu {range} gösteriyor.",
  "The simulation puts this {range}.": "Simülasyon bunu {range} gösteriyor.",
  "of simulated paths end below the {paid} paid in over {years} year, under these assumptions.":
    "oranında, simüle edilen yollar {years} yılda yatırılan toplam {paid} tutarının altında bitiyor (bu varsayımlar altında).",
  "of simulated paths end below the {paid} paid in over {years} years, under these assumptions.":
    "oranında, simüle edilen yollar {years} yılda yatırılan toplam {paid} tutarının altında bitiyor (bu varsayımlar altında).",
  "In the worst 5 out of 100 {units}, the plan ends below {value}.":
    "En kötü 5 / 100 {units} içinde plan {value} altında bitiyor.",
  "Across those worst 5 {units} in 100, the average ending value is {value}.":
    "Bu en kötü 5 / 100 {units} içinde ortalama bitiş değeri {value}.",
  "In a typical {unit}, the largest fall from a previous high is {typical}. In 1 out of 20, it is {bad} or more.":
    "Tipik bir {unit} içinde önceki zirveden en büyük düşüş {typical}. Her 20 durumdan 1'inde bu düşüş {bad} ya da daha fazla.",
  "chance of reaching the goal": "hedefe ulaşma olasılığı",
  "chance of ending below what was paid in": "yatırılan tutarın altında bitme olasılığı",
  "Only one model was run, so there is no model comparison for the {what}.":
    "Yalnızca bir model çalıştırıldı, bu yüzden {what} için model karşılaştırması yok.",
  "Both models give about {pct} for the {what}.": "İki model de {what} için yaklaşık {pct} veriyor.",
  "All {n} models give about {pct} for the {what}.": "{n} modelin hepsi {what} için yaklaşık {pct} veriyor.",
  "Depending on the model, the {what} is roughly {lo} to {hi}. That spread is a rough sign of model error, which the intervals do not include.":
    "Modele bağlı olarak {what} kabaca {lo} ile {hi} arasında. Bu fark, aralıkların kapsamadığı model hatasına dair kaba bir işarettir.",
  "{hits} of {windows}": "{hits} / {windows}",
  "past {years}-year periods in the data would have reached {amount} with this plan.":
    "verideki {years} yıllık geçmiş dönem bu planla {amount} hedefine ulaşırdı.",
  "past {years}-year periods in the data would have ended below the {amount} paid in.":
    "verideki {years} yıllık geçmiş dönem, yatırılan {amount} tutarının altında biterdi.",
  "Stress test: these {windows} periods overlap and share most of their months, so this count is not a chance of what comes next.":
    "Stres testi: bu {windows} dönem birbiriyle örtüşür ve aylarının çoğunu paylaşır; bu sayı gelecekte olacakların olasılığı değildir.",

  // Explanations (explain.ts)
  "Top edge of the light band": "Açık bandın üst kenarı",
  "95th percentile": "95. yüzdelik",
  "A future where markets went much better than usual. Only 1 in 20 {units} ends higher.":
    "Piyasaların olağandan çok daha iyi gittiği bir gelecek. Her 20 {units} içinden yalnızca 1'i daha yüksekte biter.",
  "Top edge of the dark band": "Koyu bandın üst kenarı",
  "75th percentile": "75. yüzdelik",
  "A future where markets went better than usual. 1 in 4 {units} ends higher.":
    "Piyasaların olağandan iyi gittiği bir gelecek. Her 4 {units} içinden 1'i daha yüksekte biter.",
  "Middle line": "Orta çizgi",
  "median, 50th percentile": "medyan, 50. yüzdelik",
  'Half of the {units} end above this line and half end below it. It is a typical outcome, not "nothing changes": it already includes the usual ups and downs and everything you pay in.':
    'Her {units} için sonuçların yarısı bu çizginin üstünde, yarısı altında biter. Bu tipik bir sonuçtur, "hiçbir şey değişmez" demek değildir: olağan iniş çıkışları ve yatırdığınız her şeyi zaten içerir.',
  "Bottom edge of the dark band": "Koyu bandın alt kenarı",
  "25th percentile": "25. yüzdelik",
  "A future where markets went worse than usual. 1 in 4 {units} ends lower.":
    "Piyasaların olağandan kötü gittiği bir gelecek. Her 4 {units} içinden 1'i daha aşağıda biter.",
  "Bottom edge of the light band": "Açık bandın alt kenarı",
  "5th percentile": "5. yüzdelik",
  "A future where markets went much worse than usual. Only 1 in 20 {units} ends lower.":
    "Piyasaların olağandan çok daha kötü gittiği bir gelecek. Her 20 {units} içinden yalnızca 1'i daha aşağıda biter.",
  'Line up all {units} from lowest to highest ending value: this is the one in the middle. It is a typical result, not a promise and not "no change".':
    'Her {units} sonucunu en düşük bitiş değerinden en yükseğe sıralayın: ortadaki budur. Tipik bir sonuçtur; bir söz değildir ve "değişiklik yok" anlamına gelmez.',
  "1 in 20 {units} ends below this amount. The other 19 end above it.":
    "Her 20 {units} içinden 1'i bu tutarın altında biter. Diğer 19'u üstünde biter.",
  "Take the worst 1 in 20 {units} and average their ending values. It shows how bad the bad cases are, not just where they start.":
    "Her 20 {units} içinden en kötü 1'ini alıp bitiş değerlerinin ortalamasını hesaplayın. Kötü senaryoların yalnızca nerede başladığını değil, ne kadar kötü olduğunu gösterir.",
  "The share of {units} that end with less money than you put in over the whole period. Fees are already taken out of the ending value.":
    "Dönem boyunca yatırdığınızdan daha az parayla biten {units} payı. Ücretler bitiş değerinden zaten düşülmüştür.",
  "The share of {units} where the withdrawals use up all the money before the end.":
    "Çekilen tutarların dönem bitmeden bütün parayı tükettiği {units} payı.",
  "The biggest drop from a high point to a later low along the way, as a share of that high. A plan can end well and still fall a long way first.":
    "Yol boyunca bir zirveden sonraki dibe en büyük düşüş, o zirvenin yüzdesi olarak. Bir plan iyi bitse de önce epey düşebilir.",
  "What is being simulated": "Neyin simüle edildiği",
  "The simulator plays your plan through many possible futures. In each one, markets move differently, month by month. None of them is a forecast; together they show how wide the range of outcomes is under your assumptions.":
    "Simülatör planınızı birçok olası gelecekten geçirir. Her birinde piyasalar ay ay farklı hareket eder. Hiçbiri bir tahmin değildir; birlikte, varsayımlarınız altında sonuçların ne kadar geniş bir aralığa yayıldığını gösterirler.",
  "The bands on the first chart": "İlk grafikteki bantlar",
  "The dark band holds the middle half of the {units}. The light band holds 9 in 10. The wider the bands, the less predictable the result.":
    "Koyu bant, her {units} sonucunun ortadaki yarısını içerir. Açık bant 10'da 9'unu içerir. Bantlar genişledikçe sonuç daha az öngörülebilir olur.",
  "The bars on the second chart": "İkinci grafikteki çubuklar",
  "Each bar counts how many {units} end in that range of values after the last year. Tall bars are common outcomes; the thin tails on each side are rare ones.":
    "Her çubuk, son yılın sonunda o değer aralığında biten {units} sayısını gösterir. Uzun çubuklar sık görülen sonuçlardır; iki yandaki ince kuyruklar nadir olanlardır.",
  "Average of the worst cases": "En kötü senaryoların ortalaması",
  Drawdown: "Düşüş (drawdown)",
  "Simulation range (confidence interval)": "Simülasyon aralığı (güven aralığı)",
  "The simulation range shows how precise the simulation is, not how certain the future is. Running more futures makes it narrower; it says nothing about whether the model or your assumptions are right.":
    "Simülasyon aralığı, geleceğin ne kadar kesin olduğunu değil, simülasyonun ne kadar hassas olduğunu gösterir. Daha çok gelecek çalıştırmak aralığı daraltır; modelin ya da varsayımlarınızın doğru olup olmadığı hakkında bir şey söylemez.",
  "Historical replay runs your plan through every real past period of the same length, one after another in the order it happened. Neighbouring periods share most of their months, so the results are a stress test: they show what the past would have done to this plan, not how likely anything is.":
    "Tarihsel tekrar, planınızı aynı uzunluktaki her gerçek geçmiş dönemden, yaşandığı sırayla tek tek geçirir. Komşu dönemler aylarının çoğunu paylaşır; bu yüzden sonuçlar bir stres testidir: bir şeyin ne kadar olası olduğunu değil, geçmişin bu plana ne yapacağını gösterir.",
  "The Student-t model lets very good and very bad months happen more often than the smooth lognormal model does, the way real markets behave in a crisis. It uses the same average returns, ups and downs, and links between investments. How often those extreme months come is set to a fixed, widely used value (ν = {nu}), because a few decades of history contain too few crisis months to measure it reliably.":
    "Student-t modeli, çok iyi ve çok kötü ayların düzgün lognormal modele göre daha sık yaşanmasına izin verir; gerçek piyasaların kriz dönemlerindeki davranışı gibi. Aynı ortalama getirileri, aynı iniş çıkışları ve yatırımlar arasındaki aynı ilişkileri kullanır. Bu aşırı ayların ne sıklıkla geleceği sabit ve yaygın kullanılan bir değerle ayarlanmıştır (ν = {nu}), çünkü birkaç on yıllık geçmişte bunu güvenilir biçimde ölçecek kadar kriz ayı yoktur.",

  // Levers (levers.ts)
  "The number of years has to stay between 1 and 50.": "Yıl sayısı 1 ile 50 arasında kalmalı.",
  "The goal has to stay above 0.": "Hedef 0'ın üzerinde kalmalı.",
  "The starting amount cannot go below 0.": "Başlangıç tutarı 0'ın altına inemez.",
  "With nothing at the start, there would be nothing to invest.": "Başlangıçta hiçbir şey olmazsa yatırılacak bir şey kalmaz.",
  "This would turn a monthly payment into a withdrawal, or the other way round.": "Bu, aylık ödemeyi para çekmeye çevirirdi (ya da tersi).",
  "With nothing at the start, the monthly amount has to stay above 0.": "Başlangıçta hiçbir şey yokken aylık tutar 0'ın üzerinde kalmalı.",
  "Taking out {value} a month instead of {base}": "Ayda {base} yerine {value} çekilirse",
  "With {value} a month instead of {base}": "Ayda {base} yerine {value} yatırılırsa",
  "Over {value} year instead of {base}": "{base} yıl yerine {value} yıl olursa",
  "Over {value} years instead of {base}": "{base} yıl yerine {value} yıl olursa",
  "With a goal of {value} instead of {base}": "Hedef {base} yerine {value} olursa",
  "Starting with {value} instead of {base}": "Başlangıç {base} yerine {value} olursa",
  "about the same": "yaklaşık aynı",
  "{sign}{n} point": "{sign}{n} puan",
  "{sign}{n} points": "{sign}{n} puan",

  // Data notes
  "Development-only data.": "Yalnızca geliştirme amaçlı veri.",
  "Limits of this data": "Bu verinin sınırları",
  "chosen automatically from the data (Politis and White method, as corrected in 2009)":
    "veriden otomatik olarak seçildi (Politis ve White yöntemi, 2009 düzeltmesiyle)",
  "a fallback value, because the data were too short or too irregular for the automatic choice":
    "yedek bir değer, çünkü veri otomatik seçim için çok kısa ya da çok düzensizdi",
  "a fixed value": "sabit bir değer",
  "Blocks of about {months} consecutive months on average, {how}. Longer blocks keep more of the real month-to-month patterns.":
    "Ortalama yaklaşık {months} ardışık aylık bloklar; {how}. Daha uzun bloklar, aydan aya gerçek örüntüleri daha çok korur.",

  // Charts
  "fitted slope {slope} (ideal -0.50)": "uydurulan eğim {slope} (ideal -0,50)",
  "slope not available": "eğim hesaplanamadı",
  "{label}: error against number of paths on log-log axes, {n} points from {lo} to {hi} paths, {slope}.":
    "{label}: log-log eksenlerde yol sayısına göre hata, {lo} ile {hi} yol arasında {n} nokta, {slope}.",
  "Measured error": "Ölçülen hata",
  "Expected error (standard error)": "Beklenen hata (standart hata)",
  "Ideal slope -1/2": "İdeal eğim -1/2",
  "paths (log scale)": "yol (log ölçek)",
  paths: "yol",
  "Standard error": "Standart hata",
  "Chart key": "Grafik açıklaması",
  "Show the numbers as a table": "Sayıları tablo olarak göster",
  "Goal you entered": "Girdiğiniz hedef",
  "{title}. The most common ending values are around {value}.": "{title}. En sık görülen bitiş değerleri {value} civarında.",
  "About {pct} of the {units} end below the goal of {goal}.": "Her {units} için sonuçların yaklaşık {pct} kadarı {goal} hedefinin altında bitiyor.",
  "Bars: {units} that reach the goal": "Çubuklar: hedefe ulaşan {units}",
  "Bars: how many {units} end at each value": "Çubuklar: her değerde kaç {units} bitiyor",
  "that end below the goal": "hedefin altında bitenler",
  "below goal": "hedefin altında",
  "Below the goal": "Hedefin altında",
  "At or above the goal": "Hedefte ya da üstünde",
  "Use the arrow keys on the chart to step through the bars.": "Çubuklar arasında gezinmek için grafikte ok tuşlarını kullanın.",
  "Ending value": "Bitiş değeri",
  Share: "Pay",
  "{title}. After {years} years, the middle line (median) is at {p50}: half of the {units} end above it, half below. The middle half end between {p25} and {p75}, and 9 in 10 between {p5} and {p95}.":
    "{title}. {years} yıl sonra orta çizgi (medyan) {p50}: her {units} için sonuçların yarısı bunun üstünde, yarısı altında bitiyor. Ortadaki yarı {p25} ile {p75}, 10'da 9'u ise {p5} ile {p95} arasında bitiyor.",
  "Light band: 9 in 10": "Açık bant: 10'da 9",
  "end inside it": "içinde biter",
  "Dark band: the middle half": "Koyu bant: ortadaki yarı",
  "Middle line: half end above, half below": "Orta çizgi: yarısı üstünde, yarısı altında biter",
  example: "örnek",
  ", one line each": ", her biri bir çizgi",
  Now: "Şimdi",
  "{n}y": "{n}y",
  "1 in 20 ends above": "20'de 1'i üstünde biter",
  "1 in 4 ends above": "4'te 1'i üstünde biter",
  "Middle line (median)": "Orta çizgi (medyan)",
  "1 in 4 ends below": "4'te 1'i altında biter",
  "1 in 20 ends below": "20'de 1'i altında biter",
  "Use the arrow keys on the chart to step through the years.": "Yıllar arasında gezinmek için grafikte ok tuşlarını kullanın.",
  ", by year": ", yıllara göre",
  Year: "Yıl",
  "1 in 20 ends below (5th percentile)": "20'de 1'i altında biter (5. yüzdelik)",
  "1 in 4 ends below (25th)": "4'te 1'i altında biter (25.)",
  "1 in 4 ends above (75th)": "4'te 1'i üstünde biter (75.)",
  "1 in 20 ends above (95th)": "20'de 1'i üstünde biter (95.)",
  "{n} out of 100 simulated futures {reached}; {m} {missed}.": "100 simüle edilen gelecekten {n} tanesi {reached}; {m} tanesi {missed}.",

  // Results page
  "How many": "Kaç",
  "There is no simulation yet. Describe a plan and run it, or open one of your saved scenarios.":
    "Henüz bir simülasyon yok. Bir plan tanımlayıp çalıştırın ya da kayıtlı senaryolarınızdan birini açın.",
  "Open saved scenarios": "Kayıtlı senaryoları aç",
  "The simulation stopped with an error: {error}": "Simülasyon bir hatayla durdu: {error}",
  "{link} to check the inputs.": "Girdileri kontrol etmek için {link}.",
  "Go back to the planner": "planlayıcıya dönün",
  "You stopped the run after {done} of {total} paths. The numbers below use those paths only, so their ranges are wider.":
    "Çalıştırmayı {total} yoldan {done} tanesi tamamlanınca durdurdunuz. Aşağıdaki sayılar yalnızca bu yolları kullanır, bu yüzden aralıkları daha geniştir.",
  "You stopped the run before any results came in.": "Çalıştırmayı herhangi bir sonuç gelmeden durdurdunuz.",
  "Interim result, still running": "Ara sonuç, hâlâ çalışıyor",
  "Partial result": "Kısmi sonuç",
  "Final result": "Kesin sonuç",
  "It shows how precise the simulation is, not how certain the future is.":
    "Geleceğin ne kadar kesin olduğunu değil, simülasyonun ne kadar hassas olduğunu gösterir.",
  "Starting the simulation…": "Simülasyon başlıyor…",
  "No results to show.": "Gösterilecek sonuç yok.",
  "{done} of {total} paths across all portfolios and models": "Tüm portföy ve modellerde {total} yoldan {done} tanesi",
  "{done} of {total} paths": "{total} yoldan {done} tanesi",
  "Stop the run": "Çalıştırmayı durdur",
  "Finished in {s} s": "{s} sn'de tamamlandı",
  "Simulation progress": "Simülasyon ilerlemesi",
  "{pct} of paths done.": "Yolların {pct} kadarı tamamlandı.",
  "reach the goal": "hedefe ulaşıyor",
  "end below what was paid in": "yatırılanın altında bitiyor",
  "fall short": "hedefin gerisinde kalıyor",
  "end at or above it": "yatırılanda ya da üstünde bitiyor",
  "Three key results": "Üç temel sonuç",
  "Typical ending value": "Tipik bitiş değeri",
  "Half of these {units} end above this value and half below.": "Her {units} için sonuçların yarısı bu değerin üstünde, yarısı altında bitiyor.",
  "Bad case": "Kötü senaryo",
  "Past periods below what was paid in": "Yatırılanın altında biten geçmiş dönemler",
  "Chance of ending below what was paid in": "Yatırılanın altında bitme olasılığı",
  "Sensitivity comparisons use simulated futures; they are not shown for the historical stress test.":
    "Duyarlılık karşılaştırmaları simüle edilen gelecekleri kullanır; tarihsel stres testi için gösterilmez.",
  "The comparisons start when this run is complete.": "Karşılaştırmalar bu çalıştırma bitince başlar.",
  "How the value could develop": "Değer nasıl gelişebilir",
  "Each year, the dark band holds the middle half of the {units} and the light band holds 9 in 10. The middle line is the typical outcome.":
    "Her yıl için koyu bant, her {units} sonucunun ortadaki yarısını; açık bant ise 10'da 9'unu içerir. Orta çizgi tipik sonuçtur.",
  " Amounts are in today's money.": " Tutarlar bugünün parasıyladır.",
  " Amounts are in future money, before inflation.": " Tutarlar gelecekteki parayladır, enflasyon düşülmemiştir.",
  "Show {n} example paths": "{n} örnek yolu göster",
  "Value over time for {name}": "{name} için zaman içindeki değer",
  "How we calculated this.": "Nasıl hesapladık.",
  "Show details": "Ayrıntıları göster",
  "Where the plan could end": "Plan nerede bitebilir",
  "How many {units} end at each value after {years} years. Tall bars are common outcomes; the low bars at each end are rare ones.":
    "{years} yıl sonunda her değerde kaç {units} bitiyor. Uzun çubuklar sık görülen sonuçlardır; iki uçtaki alçak çubuklar nadir olanlardır.",
  "Ending values for {name}": "{name} için bitiş değerleri",
  "Key figures": "Temel sayılar",
  "Middle outcome (median)": "Ortadaki sonuç (medyan)",
  "Half of the {units} end above this, half below.": "Her {units} için sonuçların yarısı bunun üstünde, yarısı altında bitiyor.",
  "Simulation range {lo} to {hi}.": "Simülasyon aralığı {lo} ile {hi} arası.",
  "The 5th percentile of ending values, sometimes called value at risk (VaR) at 95%. 5 paths in 100 end below it.":
    "Bitiş değerlerinin 5. yüzdeliği; bazen %95 düzeyinde riske maruz değer (VaR) olarak da adlandırılır. 100 yoldan 5'i bunun altında biter.",
  "The average of the worst 5% of ending values, also called conditional value at risk (CVaR) or expected shortfall. It says how bad the bad cases are on average.":
    "Bitiş değerlerinin en kötü %5'inin ortalaması; koşullu riske maruz değer (CVaR) ya da beklenen kayıp olarak da bilinir. Kötü senaryoların ortalamada ne kadar kötü olduğunu söyler.",
  "Share of past periods ending below what was paid in": "Yatırılanın altında biten geçmiş dönemlerin payı",
  "In this plan you put in {amount} in total.": "Bu planda toplam {amount} yatırıyorsunuz.",
  "Simulation range: {range}.": "Simülasyon aralığı: {range}.",
  "Share of past periods where the money runs out": "Paranın tükendiği geçmiş dönemlerin payı",
  "Chance the money runs out": "Paranın tükenme olasılığı",
  "Counted up to year {n}.": "{n}. yıla kadar sayıldı.",
  "About these numbers": "Bu sayılar hakkında",
  "About the simulation ranges": "Simülasyon aralıkları hakkında",
  "How far it could fall along the way ({term})": "Yol boyunca ne kadar düşebilir ({term})",
  "Maximum drawdown: the largest drop from a previous high to a later low on a path, measured month by month. A plan can end well and still fall a long way first.":
    "Maksimum düşüş: bir yol üzerinde önceki bir zirveden sonraki dibe en büyük düşüş, ay ay ölçülür. Bir plan iyi bitse de önce epey düşebilir.",
  drawdown: "drawdown",
  "Assumptions behind these numbers": "Bu sayıların arkasındaki varsayımlar",
  "Everything above depends on these inputs. Change them in the planner and run again to see how much they matter.":
    "Yukarıdaki her şey bu girdilere bağlıdır. Ne kadar önemli olduklarını görmek için planlayıcıda değiştirip yeniden çalıştırın.",
  "Change the inputs": "Girdileri değiştir",
  Typical: "Tipik",
  "1 in 20": "20'de 1",
  "{model} (stress test)": "{model} (stres testi)",
};
