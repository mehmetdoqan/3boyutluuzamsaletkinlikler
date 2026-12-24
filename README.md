# Birim Küp · Öğretmen Paneli

3B uzamsal algı eğitimi için web uygulaması. GitHub Pages'te çalışır, verileri Supabase'te saklar.

## Kurulum (yaklaşık 10 dakika)

1. **Depo:** Bu klasörün içindekileri boş GitHub deponuza yükleyin (`main` dalı).
2. **Supabase:** supabase.com'da ücretsiz proje açın → **SQL Editor** → `supabase/schema.sql` içeriğini yapıştırıp **Run**.
   Ardından **Authentication → Providers → Email**: okul kullanımında "Confirm email" kapalıysa kayıt hemen çalışır; açıksa gelen e-postadaki bağlantı gerekir.
3. **Bağlantı:** Supabase → **Project Settings → API Keys**: `Project URL` ve `sb_publishable_…` (eski adıyla `anon public`) anahtarını `config.js` dosyasına yazın. (`sb_secret_…` veya `service_role` anahtarını asla yazmayın.)
4. **Yayın:** Depoda **Settings → Pages → Source: GitHub Actions** seçin. Bunun için depoda `.github/workflows/pages.yml` dosyası bulunmalıdır (gizli klasör olduğundan sürükle-bırak yüklemede atlanabilir). `main`'e her gönderimde site otomatik yayınlanır: `https://KULLANICI.github.io/DEPO/`.
5. **Supabase → Authentication → URL Configuration:** Site URL olarak yukarıdaki adresi girin.

## Kullanım
- **Hesap** sekmesinden öğretmen hesabı açıp giriş yapın. Bu tarayıcıda hesabınızda olmayan sınıf varsa eklemek isteyip istemediğiniz sorulur. Çevrimdışı değişiklikler bağlantı gelince gönderilir. **Çıkış yap** öğrenci verilerini bilgisayardan siler; ortak bilgisayarda mutlaka çıkış yapın.
- **Öğrenci → Kısa kod oluştur:** 6 haneli kodu öğrencilere verin. Öğrenci **Öğrenci girişi**'ne kodu ve adını yazar; sonuçlar bitince otomatik Gelişim sayfasına düşer. Ders bitince kodu aynı sayfadaki **Açık etkinlikler** listesinden kapatın.
- **Sunum:** Öğrenci adları ve sonuçlar, siz **Değerlendirmeyi aç** demeden projeksiyonda görünmez.
- Giriş yapılmazsa veya `config.js` boşsa uygulama eskisi gibi yalnızca tarayıcıda çalışır (BK1/BS1 kod yöntemi de geçerlidir).

## Güvenlik
- Her öğretmen yalnızca kendi satırlarını görür (Row Level Security).
- Öğrenciler tablolara erişemez; yalnızca `get_activity` ve `submit_activity` işlevlerini çağırır, bunlar kodu bilen öğrenciye etkinliği verir ve sonuç ekler.
- Öğrenci adı olarak ad ve soyadın ilk harfini kullanmanız önerilir (kişisel veri azaltma).


## Güncelleme
Kurulumunuz Kasım 2026'dan kalmaysa `supabase/guncelleme-1.sql` dosyasını SQL Editor'de bir kez çalıştırın. Çalıştırmasanız da uygulama çalışır, ancak etkinlik kodu olan biri sınıftaki öğrenci adlarını sorgulayabilir.
