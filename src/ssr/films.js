/**
 * The films on /communications, as the renderer needs them for a shared
 * link: a page per film and language whose card shows that language's
 * title, description and poster, and names the video for the fetchers that
 * play one inline (Discord, Telegram).
 *
 * The renderer's image carries src/ssr and not the locale files, so the
 * title and description are copied here from communications.promo_title
 * and promo_desc; tests/unit/ssrFilms.test.js fails when the two drift.
 * The files are rendered by fontem/dargle-animation and live in each
 * environment's MinIO bucket under media/promo/<film>/.
 */

/** The 24 official languages, as dargle.eu lists them. */
export const FILM_LANGS = ['bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu', 'it', 'lt', 'lv', 'mt', 'nl', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv']

export const FILMS = {
  'so-much-noise': {
    width: 1920,
    height: 1080,
    posterWidth: 1280,
    posterHeight: 720,
    text: {
    bg: { title: "Толкова шум", description: "Едноминутен филм за ежедневните твърдения и данните, с които те могат да бъдат проверени, на всички 24 официални езика на ЕС." },
    cs: { title: "Tolik hluku", description: "Minutový film o každodenních tvrzeních a datech, kterými je lze ověřit, ve všech 24 úředních jazycích EU." },
    da: { title: "Så meget støj", description: "En film på ét minut om hverdagens påstande og de data, der kan efterprøve dem, på alle 24 officielle EU-sprog." },
    de: { title: "So viel Lärm", description: "Ein einminütiger Film über alltägliche Behauptungen und die Daten, mit denen sie sich prüfen lassen, in allen 24 Amtssprachen der EU." },
    el: { title: "Τόσος θόρυβος", description: "Μια ταινία ενός λεπτού για τους καθημερινούς ισχυρισμούς και τα δεδομένα που μπορούν να τους ελέγξουν, και στις 24 επίσημες γλώσσες της ΕΕ." },
    en: { title: "So much noise", description: "A one-minute film about everyday claims and the data that can check them, in all 24 official EU languages." },
    es: { title: "Tanto ruido", description: "Una película de un minuto sobre las afirmaciones de cada día y los datos que permiten comprobarlas, en las 24 lenguas oficiales de la UE." },
    et: { title: "Nii palju müra", description: "Üheminutiline film igapäevastest väidetest ja andmetest, millega neid saab kontrollida, kõigis 24 ELi ametlikus keeles." },
    fi: { title: "Paljon melua", description: "Minuutin elokuva arjen väitteistä ja tiedoista, joilla ne voi tarkistaa, kaikilla EU:n 24 virallisella kielellä." },
    fr: { title: "Tant de bruit", description: "Un film d'une minute sur les affirmations du quotidien et les données qui permettent de les vérifier, dans les 24 langues officielles de l'UE." },
    ga: { title: "Gleo gan stad", description: "Scannán nóiméid faoi éilimh an lae inniu agus na sonraí ar féidir iad a sheiceáil leo, sna 24 theanga oifigiúla de chuid an AE." },
    hr: { title: "Toliko buke", description: "Jednominutni film o svakodnevnim tvrdnjama i podacima kojima ih se može provjeriti, na sva 24 službena jezika EU-a." },
    hu: { title: "Annyi zaj", description: "Egyperces film a mindennapi állításokról és az adatokról, amelyekkel ellenőrizhetők, az EU mind a 24 hivatalos nyelvén." },
    it: { title: "Tanto rumore", description: "Un film di un minuto sulle affermazioni di tutti i giorni e sui dati che permettono di verificarle, in tutte le 24 lingue ufficiali dell'UE." },
    lt: { title: "Tiek triukšmo", description: "Minutės trukmės filmas apie kasdienius teiginius ir duomenis, kuriais juos galima patikrinti, visomis 24 oficialiosiomis ES kalbomis." },
    lv: { title: "Daudz trokšņa", description: "Vienu minūti gara filma par ikdienas apgalvojumiem un datiem, ar kuriem tos var pārbaudīt, visās 24 ES oficiālajās valodās." },
    mt: { title: "Tant storbju", description: "Film ta' minuta dwar l-istqarrijiet ta' kuljum u d-data li tista' tivverifikahom, fl-24 lingwa uffiċjali kollha tal-UE." },
    nl: { title: "Zoveel lawaai", description: "Een film van één minuut over alledaagse beweringen en de gegevens waarmee ze te controleren zijn, in alle 24 officiële talen van de EU." },
    pl: { title: "Tyle szumu", description: "Minutowy film o codziennych twierdzeniach i danych, którymi można je sprawdzić, we wszystkich 24 językach urzędowych UE." },
    pt: { title: "Tanto ruído", description: "Um filme de um minuto sobre as afirmações do dia a dia e os dados que permitem verificá-las, nas 24 línguas oficiais da UE." },
    ro: { title: "Atâta zgomot", description: "Un film de un minut despre afirmațiile de zi cu zi și datele care le pot verifica, în toate cele 24 de limbi oficiale ale UE." },
    sk: { title: "Toľko hluku", description: "Minútový film o každodenných tvrdeniach a údajoch, ktorými ich možno overiť, vo všetkých 24 úradných jazykoch EÚ." },
    sl: { title: "Toliko hrupa", description: "Enominutni film o vsakdanjih trditvah in podatkih, s katerimi jih je mogoče preveriti, v vseh 24 uradnih jezikih EU." },
    sv: { title: "Så mycket brus", description: "En film på en minut om vardagens påståenden och de data som kan pröva dem, på alla 24 officiella EU-språk." },
    },
  },
}

/** The page a share link opens, and the files behind it. */
export function filmPath(film, lang) {
  return `/communications/${film}/${lang}`
}

export function filmMedia(film, lang) {
  const base = `/media/promo/${film}/${lang}`
  return { video: `${base}.mp4`, poster: `${base}.jpg` }
}

export function isFilm(film, lang) {
  return Object.hasOwn(FILMS, film) && FILM_LANGS.includes(lang)
}
