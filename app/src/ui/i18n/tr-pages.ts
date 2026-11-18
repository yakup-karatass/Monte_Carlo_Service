// Turkish: result components, landing, about, saved scenarios and not-found pages.
export const TR_PAGES: Record<string, string> = {
  // Assumptions card
  Paths: "Yollar",
  Fees: "Ücretler",
  Inflation: "Enflasyon",
  Never: "Hiçbir zaman",
  "Once a year": "Yılda bir",
  "Every month": "Her ay",
  Models: "Modeller",
  "Student-t tails": "Student-t kuyrukları",
  "degrees of freedom (fixed, not estimated; a lower ν means fatter tails)": "serbestlik derecesi (sabit, tahmin edilmiyor; daha düşük ν daha kalın kuyruk demektir)",
  "Replay windows": "Tekrar pencereleri",
  overlapping: "örtüşen",
  "-year periods from the data": " yıllık dönem (veriden)",
  "Bootstrap blocks": "Bootstrap blokları",
  Data: "Veri",
  "Your own assumptions:": "Kendi varsayımlarınız:",
  "expected yearly return,": "beklenen yıllık getiri,",
  volatility: "oynaklık",
  " (no source given)": " (kaynak belirtilmedi)",
  "Bundled snapshot": "Paketlenmiş anlık görüntü",
  ". License:": ". Lisans:",
  ". Retrieved": ". Alındığı tarih:",
  "Your upload": "Yüklemeniz",
  ". Checksum": ". Sağlama toplamı",
  ". You are responsible for its license. Someone opening this scenario without the same file cannot reproduce the result.":
    ". Lisansından siz sorumlusunuz. Bu senaryoyu aynı dosya olmadan açan biri sonucu yeniden üretemez.",
  "at the start,": "başlangıçta,",
  "each month": "her ay",
  ", for": ", süre:",
  "years.": "yıl.",
  "a year, taken monthly": "yıllık, aylık olarak düşülür",
  "Not taken out: amounts are in future money.": "Düşülmüyor: tutarlar gelecekteki parayladır.",
  "Taken out at a fixed {pct} a year: amounts are in today's money.": "Yılda sabit {pct} olarak düşülüyor: tutarlar bugünün parasıyladır.",
  "Taken out using the inflation series in the data: amounts are in today's money.": "Verideki enflasyon serisiyle düşülüyor: tutarlar bugünün parasıyladır.",
  "per portfolio and model": "portföy ve model başına",
  Engine: "Motor",
  Version: "Sürüm",
  ", spec": ", şartname",
  Seed: "Tohum değeri",
  Fingerprint: "Parmak izi",
  "SHA-256 of the inputs, seed, engine version and data reference": "Girdilerin, tohum değerinin, motor sürümünün ve veri referansının SHA-256 özeti",
  Created: "Oluşturulma",
  "What this ignores": "Bunun hesaba katmadıkları",
  "Taxes, which depend on your country and account type.": "Ülkenize ve hesap türünüze bağlı vergiler.",
  "Changes in behavior, such as selling after a fall or pausing contributions.": "Davranış değişiklikleri; örneğin bir düşüşten sonra satmak ya da katkıları durdurmak.",
  "Regime shifts: the future may not look like the data or assumptions used.": "Rejim değişiklikleri: gelecek, kullanılan veriye ya da varsayımlara benzemeyebilir.",
  "Estimation error: the expected returns and volatilities themselves are uncertain.": "Tahmin hatası: beklenen getiriler ve oynaklıkların kendisi de belirsizdir.",
  "Currency risk: all returns are assumed to be in the chosen currency already.": "Kur riski: tüm getirilerin zaten seçilen para biriminde olduğu varsayılır.",

  // Compare
  Portfolio: "Portföy",
  "Portfolios side by side": "Portföyler yan yana",
  "Ordered by the measure you choose, under these assumptions and the {model}.": "Seçtiğiniz ölçüye göre sıralandı; bu varsayımlar ve {model} altında.",
  "Order by": "Sırala",
  "Portfolios ordered by": "Portföylerin sıralama ölçüsü:",
  Order: "Sıra",
  "Chance of reaching the goal": "Hedefe ulaşma olasılığı",
  "Bad case (worst 5%)": "Kötü senaryo (en kötü %5)",
  "Typical fall": "Tipik düşüş",
  "Ends below paid in": "Yatırılanın altında biter",
  "The simulation ranges of the first two overlap on this measure, so the simulation cannot tell them apart. ":
    "İlk ikisinin simülasyon aralıkları bu ölçüde örtüşüyor; bu yüzden simülasyon ikisini birbirinden ayıramıyor. ",
  "A higher place on one measure often comes with a lower place on another. Which measure matters more is your call.":
    "Bir ölçüde üst sırada olmak çoğu zaman başka bir ölçüde alt sırada olmakla birlikte gelir. Hangi ölçünün daha önemli olduğu sizin kararınız.",
  "Highest chance of reaching the goal": "En yüksek hedefe ulaşma olasılığı",
  "Highest bad-case value (worst 5%)": "En yüksek kötü senaryo değeri (en kötü %5)",
  "Smallest typical fall along the way": "Yol boyunca en küçük tipik düşüş",
  "Lowest chance of ending below what was paid in": "Yatırılanın altında bitme olasılığı en düşük",

  // Model agreement
  "This run used one model ({name}). Turn on more models under Options in the planner to compare them: up to four with historical data.":
    "Bu çalıştırmada tek model kullanıldı ({name}). Karşılaştırmak için planlayıcıdaki Seçenekler bölümünden daha fazla model açın: tarihsel veriyle dörde kadar.",
  "This run used one model ({name}). The Student-t model also works with your own assumptions; the historical bootstrap and the historical replay need historical data (a bundled snapshot or an uploaded CSV).":
    "Bu çalıştırmada tek model kullanıldı ({name}). Student-t modeli kendi varsayımlarınızla da çalışır; tarihsel bootstrap ve tarihsel tekrar ise tarihsel veri gerektirir (paketlenmiş bir anlık görüntü ya da yüklenmiş bir CSV).",
  "Do the models agree?": "Modeller aynı fikirde mi?",
  "No return model is right. Comparing several gives a rough sense of how much the answer depends on the model choice, an error the simulation ranges do not include.":
    "Hiçbir getiri modeli tam doğru değildir. Birkaçını karşılaştırmak, cevabın model seçimine ne kadar bağlı olduğuna dair kaba bir fikir verir; bu, simülasyon aralıklarının kapsamadığı bir hatadır.",
  "{model}: {value} (simulation range {range})": "{model}: {value} (simülasyon aralığı {range})",
  "{model} (stress test): {value} of {n} overlapping past periods. Not a probability, so it is not on the chart.":
    "{model} (stres testi): örtüşen {n} geçmiş dönemin {value} kadarı. Bir olasılık değildir, bu yüzden grafikte yer almaz.",
  "{model} (stress test): {value} of the overlapping past periods. Not a probability, so it is not on the chart.":
    "{model} (stres testi): örtüşen geçmiş dönemlerin {value} kadarı. Bir olasılık değildir, bu yüzden grafikte yer almaz.",
  "The historical models can only repeat what is in the data. A future unlike the past is outside what they show.":
    "Tarihsel modeller yalnızca verideki şeyleri tekrarlayabilir. Geçmişe benzemeyen bir gelecek, gösterdiklerinin dışında kalır.",

  // Levers
  "What changes the answer": "Cevabı ne değiştirir",
  "Each line runs the plan again with one input changed and everything else the same, using": "Her satır, tek bir girdiyi değiştirip geri kalan her şeyi aynı bırakarak planı yeniden çalıştırır; kullanılan:",
  "simulated futures. It shows how much each input matters under these assumptions; it is not a suggestion to change it.":
    "simüle edilen gelecek. Bu varsayımlar altında her girdinin ne kadar önemli olduğunu gösterir; onu değiştirmeye yönelik bir öneri değildir.",
  "The comparisons could not be worked out:": "Karşılaştırmalar hesaplanamadı:",
  "re-runs in": "yeniden çalıştırma, süre:",
  "Figures are the share of simulated futures that reach the goal.": "Sayılar, hedefe ulaşan simüle edilen geleceklerin payıdır.",
  "Figures are the typical (median) ending value.": "Sayılar tipik (medyan) bitiş değeridir.",
  becomes: "olur",
  "Working this out…": "Hesaplanıyor…",
  "Could not be worked out": "Hesaplanamadı",
  "Not shown": "Gösterilmiyor",

  // Save scenario
  "Save these inputs as a scenario": "Bu girdileri senaryo olarak kaydet",
  "Storage is not available in this browser, so saved scenarios last until you close this tab.":
    "Bu tarayıcıda depolama kullanılamıyor; kayıtlı senaryolar bu sekmeyi kapatana kadar kalır.",
  "Saved in this browser only. Results are not stored; they are recomputed from the inputs and seed.":
    "Yalnızca bu tarayıcıda kaydedilir. Sonuçlar saklanmaz; girdilerden ve tohum değerinden yeniden hesaplanır.",
  "Save scenario": "Senaryoyu kaydet",
  "Scenario saved.": "Senaryo kaydedildi.",
  "See saved scenarios": "Kayıtlı senaryoları gör",

  // Explain panel
  "How to read this chart": "Bu grafik nasıl okunur",
  "What am I looking at?": "Neye bakıyorum?",
  "A short guide to every chart and number on this page, in plain words. Nothing here is a forecast or advice: it describes what the simulation produced under the assumptions you entered.":
    "Bu sayfadaki her grafik ve sayı için sade bir dille kısa bir rehber. Buradaki hiçbir şey tahmin ya da tavsiye değildir: girdiğiniz varsayımlar altında simülasyonun ne ürettiğini anlatır.",

  // Landing
  "See the range of outcomes before you invest.": "Yatırım yapmadan önce olası sonuçların aralığını görün.",
  "Describe a savings plan and the portfolios you are weighing. RiskLens simulates 100,000 possible futures and shows how likely the plan is to reach your goal, how bad it could get, and how sure that answer is.":
    "Bir birikim planı ve düşündüğünüz portföyleri tanımlayın. RiskLens 100.000 olası geleceği simüle eder; planın hedefinize ulaşma olasılığını, işlerin ne kadar kötü gidebileceğini ve bu cevabın ne kadar güvenilir olduğunu gösterir.",
  "Try it": "Deneyin",
  "How it works": "Nasıl çalışır",
  "Free, no signup. The simulation runs on your device; nothing you enter leaves it.": "Ücretsiz, kayıt yok. Simülasyon cihazınızda çalışır; girdiğiniz hiçbir şey cihazınızdan çıkmaz.",
  "What a Monte Carlo simulation does": "Monte Carlo simülasyonu ne yapar",
  "A single projected return hides how wide the range of outcomes is. A Monte Carlo simulation replaces that one number with many plausible futures.":
    "Tek bir tahmini getiri, sonuçların ne kadar geniş bir aralığa yayıldığını gizler. Monte Carlo simülasyonu bu tek sayının yerine birçok makul gelecek koyar.",
  "Step 1": "Adım 1",
  "Describe the plan": "Planı tanımlayın",
  "Starting amount, monthly contribution, time horizon, a goal, and the assets you would hold, with your own return assumptions or historical data.":
    "Başlangıç tutarı, aylık katkı, süre, bir hedef ve tutacağınız varlıklar; kendi getiri varsayımlarınızla ya da tarihsel veriyle.",
  "Step 2": "Adım 2",
  "Draw many futures": "Birçok gelecek üretin",
  "The simulator draws 100,000 sequences of monthly returns from a return model and plays the plan through each one, month by month.":
    "Simülatör bir getiri modelinden 100.000 aylık getiri dizisi üretir ve planı her birinden ay ay geçirir.",
  "Step 3": "Adım 3",
  "Read the spread": "Dağılımı okuyun",
  "You see the share of futures that reach the goal, how low the bad cases go, and an interval that shows how precise the estimate is.":
    "Hedefe ulaşan geleceklerin payını, kötü senaryoların ne kadar aşağı indiğini ve tahminin ne kadar hassas olduğunu gösteren bir aralığı görürsünüz.",
  "Numbers you can check": "Kontrol edebileceğiniz sayılar",
  "Every figure has an interval": "Her sayının bir aralığı var",
  "Each probability comes with the range the simulation supports, and a note that the range covers simulation error only.":
    "Her olasılık, simülasyonun desteklediği aralıkla ve bu aralığın yalnızca simülasyon hatasını kapsadığına dair bir notla birlikte gelir.",
  "Four return models, side by side": "Dört getiri modeli, yan yana",
  "Smooth returns, fat tails, a bootstrap of real past months and a replay of real past periods. A model agreement panel shows how much the answer moves when the return model changes.":
    "Düzgün getiriler, kalın kuyruklar, gerçek geçmiş aylardan bir bootstrap ve gerçek geçmiş dönemlerin tekrarı. Model uyumu paneli, getiri modeli değiştiğinde cevabın ne kadar oynadığını gösterir.",
  "Assumptions on the same page": "Varsayımlar aynı sayfada",
  "The model, data source and license, fees, inflation and rebalancing sit next to every result.": "Model, veri kaynağı ve lisansı, ücretler, enflasyon ve yeniden dengeleme her sonucun yanında durur.",
  "Reproducible results": "Yeniden üretilebilir sonuçlar",
  "Each run records its seed, engine version and a fingerprint, so the same inputs give the same numbers.":
    "Her çalıştırma tohum değerini, motor sürümünü ve bir parmak izini kaydeder; böylece aynı girdiler aynı sayıları verir.",
  "Educational simulation. Results are hypothetical and depend on the assumptions you enter. This is not investment advice.":
    "Eğitim amaçlı simülasyon. Sonuçlar varsayımsaldır ve girdiğiniz varsayımlara bağlıdır. Bu bir yatırım tavsiyesi değildir.",

  // About
  "What this is": "Bu nedir",
  "RiskLens is an educational tool. It simulates many possible futures for an investment plan and shows the range of outcomes under the assumptions you enter. It does not know your situation, it does not predict markets, and it does not tell anyone what to invest in.":
    "RiskLens eğitim amaçlı bir araçtır. Bir yatırım planı için birçok olası geleceği simüle eder ve girdiğiniz varsayımlar altında sonuçların aralığını gösterir. Durumunuzu bilmez, piyasaları tahmin etmez ve kimseye neye yatırım yapacağını söylemez.",
  "How to read the results": "Sonuçlar nasıl okunur",
  "Every number holds only under the assumptions shown next to it. Different assumptions give different numbers.":
    "Her sayı yalnızca yanında gösterilen varsayımlar altında geçerlidir. Farklı varsayımlar farklı sayılar verir.",
  "The ranges next to each number cover simulation error only, not whether the model or the inputs are right.":
    "Her sayının yanındaki aralıklar yalnızca simülasyon hatasını kapsar; modelin ya da girdilerin doğru olup olmadığını kapsamaz.",
  "Past data and entered assumptions may not describe the future.": "Geçmiş veriler ve girilen varsayımlar geleceği anlatmayabilir.",
  "Taxes, fees you did not enter, and changes in behavior are not included.": "Vergiler, girmediğiniz ücretler ve davranış değişiklikleri dahil değildir.",
  Privacy: "Gizlilik",
  "The simulation runs in your browser. Nothing you enter, and no file you upload, is sent to a server. There are no cookies, accounts, analytics or trackers. Saved scenarios are kept in this browser's storage only.":
    "Simülasyon tarayıcınızda çalışır. Girdiğiniz hiçbir şey ve yüklediğiniz hiçbir dosya bir sunucuya gönderilmez. Çerez, hesap, analitik ya da izleyici yoktur. Kayıtlı senaryolar yalnızca bu tarayıcının deposunda tutulur.",
  "Data and licenses": "Veri ve lisanslar",
  "Bundled data is used only where its license allows redistribution, and each result names its data source and license. If you upload your own data, you are responsible for its license.":
    "Paketlenmiş veri yalnızca lisansının yeniden dağıtıma izin verdiği yerde kullanılır ve her sonuç veri kaynağını ve lisansını belirtir. Kendi verinizi yüklerseniz lisansından siz sorumlusunuz.",
  "More detail:": "Daha fazla ayrıntı:",
  methodology: "yöntem",
  and: "ve",
  validation: "doğrulama",

  // Not found
  "Page not found": "Sayfa bulunamadı",
  "This address does not match a page. Start from the home page or plan a simulation.": "Bu adres bir sayfayla eşleşmiyor. Ana sayfadan başlayın ya da bir simülasyon planlayın.",
  "Go to the home page": "Ana sayfaya git",

  // Saved
  "The snapshot {id} is no longer listed. Choose another data source in the planner.": "{id} anlık görüntüsü artık listede yok. Planlayıcıda başka bir veri kaynağı seçin.",
  "This scenario used the file {name}. Upload it again in the planner (What you invest in, Advanced) to run it.":
    "Bu senaryo {name} dosyasını kullandı. Çalıştırmak için dosyayı planlayıcıda yeniden yükleyin (Neye yatırım yapıyorsunuz, Gelişmiş).",
  "Saved scenarios": "Kayıtlı senaryolar",
  "Scenarios store the inputs and seed, not the results. Running one again recomputes it.": "Senaryolar sonuçları değil, girdileri ve tohum değerini saklar. Yeniden çalıştırınca baştan hesaplanır.",
  " Storage is not available in this browser, so this list lasts until you close the tab.": " Bu tarayıcıda depolama kullanılamıyor; bu liste sekmeyi kapatana kadar kalır.",
  "Loading saved scenarios…": "Kayıtlı senaryolar yükleniyor…",
  "Saved scenarios could not be read:": "Kayıtlı senaryolar okunamadı:",
  'No saved scenarios yet. After a run, use "Save scenario" at the bottom of the results to keep its inputs here.':
    'Henüz kayıtlı senaryo yok. Bir çalıştırmadan sonra, girdilerini burada tutmak için sonuçların en altındaki "Senaryoyu kaydet" düğmesini kullanın.',
  "years,": "yıl,",
  "Run again": "Yeniden çalıştır",
  "Open in planner": "Planlayıcıda aç",
  "Delete for good": "Kalıcı olarak sil",
  "Keep it": "Kalsın",
  Delete: "Sil",
  "Needs the file": "Gereken dosya:",
  ". Open it in the planner and upload the file again.": ". Planlayıcıda açıp dosyayı yeniden yükleyin.",
};
