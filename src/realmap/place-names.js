// Mapped names as they are written on screen: the map's banner, the city map and its labels all read them from here.
const SPELLED = {
  'गांधी संग्रहालय पटना': 'Gandhi Sangrahalaya', 'दरभंगा हाउस': 'Darbhanga House', 'इन्दिरा गाँधी आकस्मिक सेन्टर': 'Indira Gandhi Emergency Centre',
  'Patna popular hosp[ital': 'Patna Popular Hospital', 'vijay nuirsing home': 'Vijay Nursing Home', 'agam kuaa thana': 'Agam Kuan Thana', 'Mahavir canser sansathan': 'Mahavir Cancer Sansthan',
  'hanuman mandir,mithapur': 'Hanuman Mandir, Mithapur', 'Buddha Smirti Museum': 'Buddha Smriti Museum', 'Patliputra Univerity': 'Patliputra University', 'Baapu Sabha ghar': 'Bapu Sabhagar',
  'Sahid Kargil Chowk': 'Kargil Chowk', 'RAM KRISHNA DWARIKA COLLEGE': 'Ram Krishna Dwarika College', 'RBI staff quarter': 'RBI Staff Quarters',
};
export const capitals = (t) => t.replace(/(^|\s)([a-z])/g, (m) => m.toUpperCase());
// The banner joins a street and the landmark beside it: each part has its own spelling.
export const placeName = (n) => (n ? SPELLED[n] ?? n.split(' · ').map((part) => SPELLED[part] ?? capitals(part)).join(' · ') : n);
