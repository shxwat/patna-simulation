// Printed and painted signs of the Patna streets: shop boards, coaching hoardings, festival flex, wall paintings,
// posters and drain covers in one atlas for the near house tiles (houses.js), and the same artwork for the boards of
// the Boring Road kit. Every business here is invented; the trades and the wording are the ones the streets carry.
import * as THREE from 'three';

const HI = '"Kohinoor Devanagari","Noto Sans Devanagari","Nirmala UI",sans-serif', EN = '"Arial Narrow",Arial,sans-serif';
const W = 2048, H = 2912, ROW = 88;

// [Hindi, English, line below, trade, board, letters, second line, shelf where it is not the usual one of the trade]
const BOARDS = [
  ['गुप्ता किराना भंडार', 'GUPTA KIRANA BHANDAR', 'चावल • दाल • तेल • मसाला', 'kirana', '#b3161b', '#fff', '#ffe14a'],
  ['माँ वैष्णवी मेडिकल हॉल', 'MAA VAISHNAVI MEDICAL HALL', 'अंग्रेजी दवा की दुकान', 'medical', '#fff', '#0b7a3a', '#c4161c'],
  ['सोनू मोबाइल रिपेयरिंग', 'SONU MOBILE REPAIRING', 'रिचार्ज • कवर • बैटरी', 'mobile', '#0a2f86', '#fff', '#ffd400'],
  ['बजरंग हार्डवेयर', 'BAJRANG HARDWARE', 'पाइप • पेंट • सीमेंट • छड़', 'hardware', '#ffd21f', '#a3121a', '#123'],
  ['चंपारण मीट हाउस', 'CHAMPARAN MEAT HOUSE', 'हांडी मटन • अहुना', 'food', '#7a0f12', '#ffd23c', '#fff'],
  ['मुन्ना चाय दुकान', 'MUNNA CHAI DUKAN', 'कुल्हड़ चाय • बिस्कुट • मट्ठी', 'food', '#1d6b35', '#fff', '#ffe14a', 'chai'],
  ['ज्ञान गंगा क्लासेज', 'GYAN GANGA CLASSES', 'BPSC • SSC • RAILWAY • दारोगा', 'books', '#0d3f9c', '#ffe14a', '#fff', 'tuition'],
  ['रौशन साइकिल स्टोर', 'RAUSHAN CYCLE STORE', 'पंचर • मरम्मत • नया साइकिल', 'tyre', '#0f5f86', '#fff', '#ffd23c'],
  ['पटना लिट्टी सेंटर', 'PATNA LITTI CENTRE', 'लिट्टी चोखा • देसी घी', 'food', '#f08a12', '#5a0d0d', '#fff', 'litti'],
  ['श्री साईं ज्वेलर्स', 'SHREE SAI JEWELLERS', 'सोना • चाँदी • गिरवी', 'plain', '#5c0b18', '#ffd873', '#fff'],
  ['न्यू फैशन टेलर्स', 'NEW FASHION TAILORS', 'सूट • शेरवानी • ब्लाउज', 'cloth', '#4a1d78', '#fff', '#ffc93c'],
  ['साहनी मछली भंडार', 'SAHNI MACHHLI BHANDAR', 'रेहू • कतला • झींगा', 'food', '#0d6d8f', '#fff', '#ffe14a'],
  ['आदर्श बुक डिपो', 'ADARSH BOOK DEPOT', 'NCERT • गेस पेपर • कॉपी', 'books', '#ffb300', '#7a1010', '#111'],
  ['मगध गैस चूल्हा रिपेयर', 'MAGADH GAS CHULHA REPAIR', 'कुकर • चूल्हा • मिक्सर', 'utensil', '#d9251c', '#fff', '#ffe14a'],
  ['अंजलि ब्यूटी पार्लर', 'ANJALI BEAUTY PARLOUR', 'केवल महिलाओं के लिए', 'plain', '#c2186b', '#fff', '#ffe3f0'],
  ['विश्वकर्मा फर्नीचर', 'VISHWAKARMA FURNITURE', 'पलंग • सोफा • अलमारी', 'furniture', '#6a3a12', '#ffe0a0', '#fff'],
  ['बिहारी जी सत्तू वाले', 'BIHARI JI SATTU WALE', 'चना सत्तू • शरबत', 'kirana', '#2c7a2c', '#fff5b0', '#fff', 'sattu'],
  ['राजा इलेक्ट्रिक', 'RAJA ELECTRIC', 'पंखा • मोटर वाइंडिंग • LED', 'hardware', '#0b3d91', '#fff', '#ffd400'],
  ['छठी मइया पूजा भंडार', 'CHHATHI MAIYA PUJA BHANDAR', 'सूप • दउरा • पूजन सामग्री', 'puja', '#e65a00', '#fff', '#ffef9a'],
  ['सिंह टायर वर्क्स', 'SINGH TYRE WORKS', 'हवा • पंचर • बैलेंसिंग', 'tyre', '#1a1a1a', '#ffd400', '#fff'],
  ['कुमार जेरॉक्स एंड साइबर', 'KUMAR XEROX & CYBER', 'फॉर्म • प्रिंट • लेमिनेशन', 'books', '#f7f7f2', '#b3161b', '#0b3d91'],
  ['मिथिला मखाना भंडार', 'MITHILA MAKHANA BHANDAR', 'दरभंगा का मखाना', 'kirana', '#8a1538', '#fff', '#ffd873'],
  ['अपना बर्तन घर', 'APNA BARTAN GHAR', 'स्टील • पीतल • काँसा', 'utensil', '#b8860b', '#fff', '#3b0d0d'],
  ['शिवम पान पैलेस', 'SHIVAM PAAN PALACE', 'मगही पान • कोल्ड ड्रिंक', 'paan', '#0f6b2f', '#ffe14a', '#fff'],
  ['डॉ॰ पी॰ रंजन क्लिनिक', 'DR. P. RANJAN CLINIC', 'सामान्य रोग • समय 5 से 8', 'medical', '#f4f8fb', '#0b4f9c', '#c4161c'],
  ['नालंदा डेयरी', 'NALANDA DAIRY', 'दूध • दही • पनीर • लस्सी', 'food', '#e8f4ff', '#0b4f9c', '#c4161c'],
  ['प्रिंस जेंट्स सैलून', 'PRINCE GENTS SALOON', 'हेयर कट • दाढ़ी • फेशियल', 'plain', '#111', '#ff5a4a', '#fff'],
  ['श्याम रेडीमेड', 'SHYAM READYMADE', 'जींस • शर्ट • लहंगा', 'cloth', '#d11a5b', '#fff', '#ffe14a'],
  ['पाटलिपुत्र स्वीट्स', 'PATLIPUTRA SWEETS', 'तिलकुट • खाजा • अनरसा', 'food', '#fbe7a6', '#8a0f14', '#8a0f14', 'khaja'],
  ['विजय ऑटो पार्ट्स', 'VIJAY AUTO PARTS', 'बाइक सर्विस • मोबिल', 'tyre', '#cc1f1f', '#fff', '#ffe14a'],
  ['जय बाबा सब्जी भंडार', 'JAI BABA SABJI BHANDAR', 'आलू • प्याज • हरी सब्जी', 'veg', '#2e8b3a', '#fff', '#ffe14a'],
  ['कौशल्या वस्त्रालय', 'KAUSHALYA VASTRALAYA', 'साड़ी • सूट • धोती-गमछा', 'cloth', '#7c0a3b', '#ffe6a8', '#fff'],
  ['सुधाकर पेंट हाउस', 'SUDHAKAR PAINT HOUSE', 'पेंट • पुट्टी • वॉटरप्रूफ', 'hardware', '#1565c0', '#fff', '#ffeb3b'],
  ['लक्ष्मी अनाज भंडार', 'LAXMI ANAJ BHANDAR', 'थोक एवं खुदरा विक्रेता', 'kirana', '#ffcc1a', '#7a1010', '#111'],
  ['ए टू जेड मोबाइल', 'A TO Z MOBILE', 'नया पुराना मोबाइल', 'mobile', '#111b3d', '#5fe0ff', '#fff'],
  ['सोनभद्र होटल', 'SONBHADRA HOTEL', 'शुद्ध शाकाहारी भोजन • ठहरने की व्यवस्था', 'food', '#8f1414', '#fff', '#ffe14a'],
  ['संजीवनी जाँच घर', 'SANJIVANI JAANCH GHAR', 'खून • शुगर • थायराइड', 'medical', '#0a7f6b', '#fff', '#ffe14a', ''],
  ['टुनटुन कबाड़ी', 'TUNTUN KABADI', 'लोहा • प्लास्टिक • रद्दी', 'hardware', '#59636b', '#fff', '#ffd23c', ''],
  ['रंगोली डिजिटल फ्लेक्स', 'RANGOLI DIGITAL FLEX', 'बैनर • पोस्टर • शादी कार्ड', 'books', '#6a1b9a', '#fff', '#ffeb3b', ''],
  ['पंडित जी समोसा वाले', 'PANDIT JI SAMOSA WALE', 'समोसा • जलेबी • कचौड़ी', 'food', '#ef6c00', '#fff', '#fff3b0', 'chai'],
  ['भारती प्लाईवुड', 'BHARATI PLYWOOD', 'दरवाजा • प्लाई • सनमाइका', 'furniture', '#3e2723', '#ffcc80', '#fff'],
  ['आर॰ के॰ चश्मा घर', 'R. K. CHASHMA GHAR', 'आँख जाँच कंप्यूटर द्वारा', 'medical', '#f5f5f5', '#1a237e', '#c4161c', ''],
  ['खुशी गिफ्ट कॉर्नर', 'KHUSHI GIFT CORNER', 'खिलौना • कॉस्मेटिक', 'plastic', '#e91e63', '#fff', '#fff59d'],
  ['यादव दूध केंद्र', 'YADAV DOODH KENDRA', 'शुद्ध गाय-भैंस का दूध', 'food', '#1b5e20', '#fff', '#fff59d'],
  ['पटना प्लास्टिक', 'PATNA PLASTIC', 'बाल्टी • कुर्सी • टब', 'plastic', '#00838f', '#fff', '#ffeb3b'],
  ['ओम साईं ट्रैवल्स', 'OM SAI TRAVELS', 'राँची • गया • सिलीगुड़ी बस टिकट', 'travel', '#ff6f00', '#fff', '#1a1a1a', ''],
  ['अमन बिरयानी कॉर्नर', 'AMAN BIRYANI CORNER', 'चिकन • मटन • अंडा रोल', 'food', '#c62828', '#ffeb3b', '#fff'],
  ['सीता राम फूल माला', 'SITA RAM PHOOL MALA', 'शादी • पूजा • गाड़ी सजावट', 'puja', '#ad1457', '#fff', '#ffeb3b'],
  ['मातृ शू हाउस', 'MATRI SHOE HOUSE', 'जूता • चप्पल • बेल्ट', 'cloth', '#212121', '#fff', '#ff5252', ''],
  ['बब्लू अंडा रोल', 'BABLU ANDA ROLL', 'चाउमीन • रोल • मोमो', 'food', '#ffd600', '#b71c1c', '#111'],
  ['सफलता कोचिंग सेंटर', 'SAFALTA COACHING CENTRE', 'वर्ग 6 से 12 • विज्ञान', 'books', '#fff', '#0d47a1', '#d50000', 'tuition'],
  ['गौरव बैटरी इन्वर्टर', 'GAURAV BATTERY INVERTER', 'सोलर • इन्वर्टर • स्टेबलाइज़र', 'hardware', '#b71c1c', '#fff', '#ffeb3b'],
  ['दरभंगा टी स्टॉल', 'DARBHANGA TEA STALL', 'चाय • मक्खन टोस्ट', 'food', '#4e342e', '#ffe0b2', '#fff', 'chai'],
  ['किसान बीज भंडार', 'KISAN BEEJ BHANDAR', 'खाद • बीज • कीटनाशक', 'kirana', '#33691e', '#fff', '#ffee58'],
  ['प्रकाश घड़ी घर', 'PRAKASH GHARI GHAR', 'घड़ी मरम्मत • सेल', 'plain', '#263238', '#ffd54f', '#fff'],
  ['बालाजी स्टील', 'BALAJEE STEEL', 'ग्रिल • गेट • शटर', 'hardware', '#0d47a1', '#ffeb3b', '#fff', ''],
  ['महाबीर लाउंड्री', 'MAHABIR LAUNDRY', 'ड्राई क्लीन • आयरन', 'cloth', '#006064', '#fff', '#b2ebf2', ''],
  ['सुरभि बुटीक', 'SURBHI BOUTIQUE', 'डिजाइनर सूट • लहंगा', 'cloth', '#880e4f', '#f8bbd0', '#fff'],
  ['चाणक्य लाइब्रेरी', 'CHANAKYA LIBRARY', 'AC • WIFI • 24 घंटे खुला', 'books', '#1b1b2f', '#ffd700', '#fff'],
  ['रवि फल भंडार', 'RAVI PHAL BHANDAR', 'सेब • केला • लीची • जूस', 'veg', '#d84315', '#fff', '#fff59d'],
  ['डिजिटल सेवा केंद्र', 'DIGITAL SEWA KENDRA', 'आधार • पैन • पासपोर्ट फॉर्म', 'books', '#0277bd', '#fff', '#ffeb3b', ''],
  ['शंकर आइसक्रीम', 'SHANKAR ICE CREAM', 'कुल्फी • लस्सी • कोल्ड ड्रिंक', 'paan', '#d81b60', '#fff', '#fff59d', 'sattu'],
  ['न्यू बिहार बैंड', 'NEW BIHAR BAND', 'शादी • तिलक • डीजे • लाइट', 'plain', '#b71c1c', '#ffd700', '#fff'],
  ['नवीन सैनिटरी', 'NAVIN SANITARY', 'नल • टाइल्स • टंकी', 'plastic', '#01579b', '#fff', '#ffeb3b'],
  ['आरोग्य मेडिकल स्टोर', 'AROGYA MEDICAL STORE', 'दवा • सर्जिकल • बेबी फूड', 'medical', '#0b7a3a', '#fff', '#ffe14a'],
  ['जीवन रेखा फार्मा', 'JEEVAN REKHA PHARMA', 'सभी दवाओं पर छूट', 'medical', '#eef7f0', '#c4161c', '#0b7a3a'],
  ['शिवशक्ति दवाखाना', 'SHIVSHAKTI DAWAKHANA', 'अंग्रेजी एवं आयुर्वेदिक दवा', 'medical', '#145ca8', '#fff', '#ffe14a'],
  ['बिट्टू मोबाइल केयर', 'BITTU MOBILE CARE', 'डिस्प्ले • चार्जर • ईयरफोन', 'mobile', '#c62828', '#fff', '#ffe14a'],
  ['स्मार्ट मोबाइल प्वाइंट', 'SMART MOBILE POINT', 'किस्त पर मोबाइल उपलब्ध', 'mobile', '#ffd21f', '#111b3d', '#b3161b'],
  ['मुसाफिर लॉज', 'MUSAFIR LODGE', 'सिंगल • डबल • डॉरमेट्री', 'travel', '#0d3f6b', '#ffe14a', '#fff', 'travel'],
  ['न्यू अतिथि गेस्ट हाउस', 'NEW ATITHI GUEST HOUSE', 'AC • नॉन AC कमरे', 'travel', '#7a1030', '#fff', '#ffd873', 'travel'],
  ['संगम यात्री निवास', 'SANGAM YATRI NIWAS', '24 घंटे चेक इन • गरम पानी', 'travel', '#f4efe0', '#8a0f14', '#0b3d91', 'travel'],
  ['विश्राम रेस्ट हाउस', 'VISHRAM REST HOUSE', 'परिवार के लिए उत्तम', 'travel', '#1b5e20', '#fff', '#ffeb3b', 'travel'],
  ['कोसी लॉज', 'KOSI LODGE', 'कमरा • बेड • लॉकर', 'travel', '#ffb300', '#4a148c', '#111', 'travel'],
  ['सागवान फर्नीचर हाउस', 'SAGWAN FURNITURE HOUSE', 'पलंग • ड्रेसिंग • दीवान', 'furniture', '#8d5524', '#fff', '#ffe14a'],
  ['विद्यार्थी पुस्तक केंद्र', 'VIDYARTHI PUSTAK KENDRA', 'नई पुरानी किताबें', 'books', '#a3121a', '#fff', '#ffe14a'],
  ['संकल्प क्लासेज', 'SANKALP CLASSES', 'BANK • SSC • TET', 'books', '#004d40', '#ffeb3b', '#fff', 'tuition'],
  ['चुनरी साड़ी सेंटर', 'CHUNARI SAREE CENTRE', 'साड़ी • लहंगा • दुपट्टा', 'cloth', '#e65100', '#fff', '#ffe082'],
  ['बक्सर लिट्टी चोखा', 'BUXAR LITTI CHOKHA', 'घी लिट्टी • बैंगन चोखा', 'food', '#5d2a0c', '#ffd23c', '#fff', 'litti'],
  ['नालंदा खाजा घर', 'NALANDA KHAJA GHAR', 'सिलाव का खाजा • तिलकुट', 'food', '#b3161b', '#ffe14a', '#fff', 'khaja'],
];
export const BOARD_TRADES = BOARDS.map((b) => b[3]);
// What stands on the shelves behind an open front with this board, as the wall atlas paints them: jars and packets
// serve many trades, the other shelves only their own. '' is a shop the atlas has no shelves for: it hangs over a shutter.
const TRADE_SHELF = { medical: 'medical', mobile: 'mobile', books: 'books', furniture: 'furniture', cloth: 'cloth', plain: '', travel: '', hardware: '', tyre: '' };
export const BOARD_SHELF = BOARDS.map((b) => b[7] ?? TRADE_SHELF[b[3]] ?? 'jars');

const HOARDINGS = [
  { t: 'ज्ञान गंगा क्लासेज', s: '71वीं BPSC • नया बैच शुरू', l: ['अनुभवी शिक्षक • टेस्ट सीरीज', 'नामांकन जारी है'], bg: ['#062a78', '#0f57c9'], fg: '#ffe14a', bar: '#ffd400', faces: 4 },
  { t: 'सफलता कोचिंग', s: 'IIT-JEE | NEET | FOUNDATION', l: ['हर रविवार फ्री टेस्ट', 'पहले पढ़ो, फिर फीस दो'], bg: ['#111', '#3b0a4d'], fg: '#fff', bar: '#ff3d2e', faces: 5 },
  { t: 'दारोगा • सिपाही • रेलवे', s: 'सफलता कोचिंग सेंटर, पटना', l: ['फिजिकल की तैयारी के साथ', 'हॉस्टल की सुविधा'], bg: ['#7a0c0c', '#d2331c'], fg: '#fff', bar: '#ffe14a', faces: 3 },
  { t: 'शादी • तिलक • रिसेप्शन', s: 'मगध उत्सव हॉल', l: ['AC हॉल • पार्किंग • कैटरिंग', 'बुकिंग चालू है'], bg: ['#5a0830', '#b3164f'], fg: '#ffe0a0', bar: '#ffd873', faces: 0 },
  { t: '2 & 3 BHK फ्लैट', s: 'गंगा व्यू अपार्टमेंट', l: ['रेडी टू मूव • बैंक लोन', 'साइट विजिट फ्री'], bg: ['#083d3a', '#11807a'], fg: '#fff', bar: '#ffb300', faces: 0 },
  { t: 'पाटलिपुत्र साड़ी महल', s: 'लगन धमाका • 50% तक छूट', l: ['बनारसी • कांजीवरम • लहंगा'], bg: ['#6b0f6b', '#c21b7a'], fg: '#fff', bar: '#ffe14a', faces: 1 },
  { t: 'संजीवनी हॉस्पिटल', s: '24 घंटे इमरजेंसी', l: ['ICU • डिलीवरी • हड्डी रोग', 'आयुष्मान कार्ड मान्य'], bg: ['#e9f6ff', '#b8e0fb'], fg: '#0b4f9c', bar: '#d61f26', faces: 2 },
  { t: 'स्पोकन इंग्लिश', s: '90 दिन में बोलना सीखें', l: ['लड़कियों के लिए अलग बैच', 'डेमो क्लास फ्री'], bg: ['#ffd400', '#ffb300'], fg: '#8a0f14', bar: '#0b3d91', faces: 1 },
];
const WALL_ADS = [
  ['मजबूत सीमेंट', 'पीढ़ियों का भरोसा', '#e8c21c', '#a3121a'], ['गंगा छाप सरसों तेल', 'शुद्ध कच्ची घानी', '#f2efe2', '#1c6b2c'],
  ['बवासीर का पक्का इलाज', 'बिना ऑपरेशन • मीठापुर', '#f6f3e6', '#a3121a'], ['यहाँ कूड़ा न फेंकें', 'स्वच्छ पटना • सुंदर पटना', '#d8e8d4', '#0b5a2a'],
  ['सत्तू पियो मस्त जियो', 'बिहारी जी सत्तू', '#1f5fa8', '#fff4c2'], ['टीएमटी सरिया', 'घर बने फौलाद', '#c5261d', '#fff'],
  ['दीवार पर लिखना मना है', '', '#efeadb', '#a3121a'], ['पढ़ेगा बिहार, बढ़ेगा बिहार', 'शिक्षा सबका अधिकार', '#bfe0ee', '#123f86'],
];
const FLEX = [
  ['छठ महापर्व', 'की हार्दिक शुभकामनाएँ', 'नवयुवक पूजा समिति', '#e65100', '#ffb300', '#fff'],
  ['दुर्गा पूजा', 'एवं दशहरा की शुभकामनाएँ', 'श्री श्री पूजा समिति', '#8e0000', '#d32f2f', '#ffe082'],
  ['सरस्वती पूजा', 'छात्र संघ • सादर आमंत्रण', 'चंदा देने वालों को धन्यवाद', '#f9a825', '#fff176', '#7a1010'],
  ['जय श्री गणेश', 'शुभ विवाह', 'आपका हार्दिक स्वागत है', '#880e4f', '#d81b60', '#ffe082'],
  ['TO-LET', 'कमरा किराये पर', 'लड़कों के लिए • पानी 24 घंटे', '#fff', '#e8eef5', '#c4161c'],
  ['रामनवमी', 'शोभा यात्रा', 'अखाड़ा समिति, पटना', '#e65100', '#ff8f00', '#fff'],
  ['कार्य प्रगति पर है', 'WORK IN PROGRESS', 'असुविधा के लिए खेद है', '#0d47a1', '#1976d2', '#fff'],
  ['नाइट क्रिकेट', 'टेनिस बॉल टूर्नामेंट', 'प्रवेश शुल्क • ट्रॉफी', '#1b5e20', '#43a047', '#ffeb3b'],
];
const POSTERS = [['हॉस्टल', 'केवल छात्र', '#ffe14a', '#a3121a'], ['BPSC', 'नया बैच', '#0b3d91', '#fff'], ['ट्यूशन', 'वर्ग 1-10', '#fff', '#111'], ['नौकरी', 'पार्ट टाइम', '#ff7043', '#fff'],
  ['टाइपिंग', 'हिन्दी-इंग्लिश', '#c8e6c9', '#1b5e20'], ['नाटक', 'कालिदास रंगालय', '#4a148c', '#ffd54f'], ['सर्कस', 'गांधी मैदान', '#d50000', '#ffeb3b'], ['कवि सम्मेलन', 'रात 8 बजे', '#f5e6c8', '#6d1b1b'],
  ['लाइब्रेरी', '₹400 महीना', '#e3f2fd', '#0d47a1'], ['जागरण', 'माँ दुर्गा', '#b71c1c', '#ffd54f'], ['दंगल', 'कुश्ती', '#fbc02d', '#3e2723'], ['रक्तदान', 'शिविर', '#fff', '#c62828'],
  ['योगा', 'सुबह 5 बजे', '#fff3e0', '#e65100'], ['गुमशुदा', 'सूचना दें', '#fafafa', '#111'], ['मेला', 'सोनपुर', '#00695c', '#fff176'], ['नेत्र जाँच', 'मुफ्त शिविर', '#e1f5fe', '#01579b']];

const rect = (x, y, w, h) => { const e = 1.5; return [(x + e) / W, 1 - (y + h - e) / H, (x + w - e) / W, 1 - (y + e) / H]; };   // u0, v bottom, u1, v top
const grid = (n, y, cols, w, h) => Array.from({ length: n }, (_, i) => rect((i % cols) * w, y + Math.floor(i / cols) * h, w, h));
export const SIGN = {
  board: [...grid(64, 0, 4, 512, ROW), ...grid(16, 2560, 4, 512, ROW)], hoarding: grid(8, 1408, 4, 512, 256), wallAd: grid(8, 1920, 4, 512, 160),
  poster: grid(16, 2240, 16, 128, 160), flex: grid(8, 2400, 8, 256, 160),
};
// Drain covers: three whole slabs, or three with one missing. They and the barricade sheet take the place of two flex sheets that never hang on a house.
SIGN.barricade = SIGN.flex[6]; SIGN.drain = [rect(1834, 2400, 130, 160), rect(1920, 2400, 128, 160)]; SIGN.lamp = rect(1793, 2402, 11, 11);

let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function text(C, s, x, y, size, max, font, color, align = 'center') {
  C.font = `700 ${size}px ${font}`; C.fillStyle = color; C.textAlign = align; C.textBaseline = 'middle';
  C.fillText(s, x, y, max);
}
// Sun, dust and rain on printed vinyl: paler toward the top, a brown film at the foot, a few runs.
function age(C, x, y, w, h, dirt = 1) {
  const g = C.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,250,232,.13)'); g.addColorStop(.45, 'rgba(120,104,80,.05)'); g.addColorStop(1, `rgba(92,74,50,${.34 * dirt})`);
  C.fillStyle = g; C.fillRect(x, y, w, h);
  for (let i = 0; i < w / 26; i++) {
    const a = x + rand() * w, l = h * (.2 + rand() * .7);
    C.fillStyle = `rgba(48,40,28,${.05 + rand() * .11 * dirt})`; C.fillRect(a, y, 1 + rand() * 2.5, l);
  }
}
function emblem(C, trade, x, y, r) {
  C.save(); C.translate(x, y);
  C.fillStyle = 'rgba(255,255,255,.93)'; C.beginPath(); C.arc(0, 0, r, 0, 7); C.fill();
  C.fillStyle = { medical: '#138a43', food: '#c9471b', kirana: '#9a6412', mobile: '#20408c', books: '#123f86', cloth: '#a81655', tyre: '#1c1c1c', veg: '#2e8b3a', puja: '#e65100' }[trade] || '#7a1010';
  const s = r * .62;
  if (trade === 'medical') { C.fillRect(-s * .28, -s, s * .56, s * 2); C.fillRect(-s, -s * .28, s * 2, s * .56); }
  else if (trade === 'mobile') { C.fillRect(-s * .5, -s, s, s * 2); C.fillStyle = '#9fd4ff'; C.fillRect(-s * .38, -s * .78, s * .76, s * 1.4); }
  else if (trade === 'books') { C.fillRect(-s, -s * .6, s * .94, s * 1.3); C.fillRect(s * .06, -s * .6, s * .94, s * 1.3); }
  else if (trade === 'tyre') { C.beginPath(); C.arc(0, 0, s, 0, 7); C.arc(0, 0, s * .5, 0, 7, true); C.fill(); }
  else if (trade === 'food') { C.beginPath(); C.arc(0, -s * .1, s, 0, Math.PI); C.fill(); C.fillRect(-s * .5, s * .8, s, s * .2); for (const q of [-.4, 0, .4]) C.fillRect(q * s - 1, -s * .9, 2.4, s * .6); }
  else if (trade === 'cloth') { C.beginPath(); C.moveTo(-s * .3, -s); C.lineTo(s * .3, -s); C.lineTo(s * .22, -s * .1); C.lineTo(s * .8, s); C.lineTo(-s * .8, s); C.lineTo(-s * .22, -s * .1); C.fill(); }
  else { C.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, q = i % 2 ? s * .55 : s; C.lineTo(Math.cos(a) * q, Math.sin(a) * q); } C.fill(); }
  C.restore();
}
// A shop board in any rectangle; `i` picks the business.
export function paintBoard(C, i, x, y, w, h, dirt = 1) {
  const [hi, en, sub, trade, bg, fg, second] = BOARDS[i % BOARDS.length];
  C.save(); C.beginPath(); C.rect(x, y, w, h); C.clip();
  const g = C.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, bg); g.addColorStop(1, new THREE.Color(bg).multiplyScalar(.72).getStyle());
  C.fillStyle = g; C.fillRect(x, y, w, h);
  const strip = h * .24, r = h * .32, both = i % 3 === 0;
  C.fillStyle = second; C.globalAlpha = .92; C.fillRect(x, y + h - strip, w, strip); C.globalAlpha = 1;
  emblem(C, trade, x + r + h * .1, y + h * .38, r);
  if (both) emblem(C, trade, x + w - r - h * .1, y + h * .38, r);
  const left = x + r * 2 + h * .2, room = w - (left - x) * (both ? 2 : 1) - h * .1, mid = left + room / 2;
  if (i % 4 === 1) { text(C, en, mid, y + h * .28, h * .34, room, EN, fg); text(C, hi, mid, y + h * .59, h * .25, room, HI, second); }
  else { text(C, hi, mid, y + h * .29, h * .42, room, HI, fg); text(C, en, mid, y + h * .63, h * .2, room, EN, second); }
  const dark = new THREE.Color(second).getHSL({}).l > .45;
  text(C, sub, x + w * .33, y + h - strip * .46, strip * .68, w * .6, HI, dark ? '#222' : '#fff');
  text(C, 'मो॰ 9' + '×'.repeat(5) + String(1000 + i * 137).slice(-4), x + w * .83, y + h - strip * .46, strip * .6, w * .3, HI, dark ? '#222' : '#fff');
  age(C, x, y, w, h, dirt);
  C.strokeStyle = 'rgba(60,58,52,.9)'; C.lineWidth = Math.max(2, h * .035); C.strokeRect(x + 1, y + 1, w - 2, h - 2);
  C.restore();
}
export function paintHoarding(C, i, x, y, w, h) {
  const a = HOARDINGS[i % HOARDINGS.length];
  C.save(); C.beginPath(); C.rect(x, y, w, h); C.clip();
  const g = C.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, a.bg[0]); g.addColorStop(1, a.bg[1]);
  C.fillStyle = g; C.fillRect(x, y, w, h);
  C.globalAlpha = .13; C.fillStyle = '#fff'; C.beginPath(); C.arc(x + w * .85, y + h * .3, h * .62, 0, 7); C.fill(); C.globalAlpha = 1;
  const room = w * (a.faces ? .94 : .9);
  text(C, a.t, x + w * .03, y + h * .15, h * .2, room, HI, a.fg, 'left');
  C.fillStyle = a.bar; C.fillRect(x + w * .03, y + h * .28, w * .62, h * .13);
  text(C, a.s, x + w * .05, y + h * .35, h * .1, w * .58, HI, new THREE.Color(a.bar).getHSL({}).l > .42 ? '#111' : '#fff', 'left');
  a.l.forEach((s, k) => text(C, '• ' + s, x + w * .04, y + h * (.52 + k * .12), h * .085, w * .56, HI, a.fg, 'left'));
  // passport photographs of the "toppers", as every coaching board has them
  for (let k = 0; k < a.faces; k++) {
    const pw = w * .1, px = x + w * (.97 - .115 * (k + 1)) , py = y + h * (k % 2 ? .5 : .46);
    C.fillStyle = ['#cfe3f5', '#f3d9d0', '#d8edd2', '#f6eebf', '#e2d6f2'][k]; C.fillRect(px, py, pw, h * .28);
    C.fillStyle = ['#7a4a2c', '#8f5a38', '#6b3f26', '#84522f', '#9a6844'][k]; C.beginPath(); C.ellipse(px + pw / 2, py + h * .115, pw * .23, h * .068, 0, 0, 7); C.fill();
    C.fillStyle = '#17120f'; C.beginPath(); C.ellipse(px + pw / 2, py + h * .075, pw * .25, h * .04, 0, Math.PI, 0); C.fill();
    C.fillStyle = ['#e9e9ee', '#2b4a86', '#b43333', '#e9e9ee', '#3b3b46'][k]; C.beginPath(); C.ellipse(px + pw / 2, py + h * .28, pw * .42, h * .1, 0, Math.PI, 0); C.fill();
    C.fillStyle = a.bar; C.fillRect(px, py + h * .28, pw, h * .07);
  }
  C.fillStyle = a.bar; C.fillRect(x, y + h * .86, w, h * .14);
  text(C, `संपर्क: 0612-2×××${40 + i * 7}  •  पटना`, x + w / 2, y + h * .93, h * .09, w * .9, HI, new THREE.Color(a.bar).getHSL({}).l > .42 ? '#111' : '#fff');
  age(C, x, y, w, h, .6);
  C.restore();
}

function paintAll(C) {
  C.fillStyle = '#8c8577'; C.fillRect(0, 0, W, H);
  for (let i = 0; i < 64; i++) paintBoard(C, i, (i % 4) * 512, Math.floor(i / 4) * ROW, 512, ROW, .5 + (i * 7 % 5) * .28);
  for (let i = 0; i < 8; i++) paintHoarding(C, i, (i % 4) * 512, 1408 + Math.floor(i / 4) * 256, 512, 256);
  WALL_ADS.forEach(([a, b, bg, fg], i) => {
    const x = (i % 4) * 512, y = 1920 + Math.floor(i / 4) * 160;
    C.fillStyle = bg; C.fillRect(x, y, 512, 160);
    text(C, a, x + 256, y + (b ? 62 : 82), 66, 480, HI, fg); if (b) text(C, b, x + 256, y + 124, 34, 440, HI, fg);
    C.strokeStyle = fg; C.lineWidth = 5; C.strokeRect(x + 8, y + 8, 496, 144);
    age(C, x, y, 512, 160, 1.3);
    // limewash coming away from the brick, and paan spat along the foot
    for (let k = 0; k < 26; k++) { C.fillStyle = `rgba(${rand() < .5 ? '150,128,104' : '206,198,180'},${.25 + rand() * .5})`; C.beginPath(); C.ellipse(x + rand() * 512, y + 50 + rand() * 110, 2 + rand() * 13, 1 + rand() * 8, rand() * 3, 0, 7); C.fill(); }
    for (let k = 0; k < 16; k++) { C.fillStyle = `rgba(116,20,14,${.3 + rand() * .45})`; const a = x + rand() * 512; C.beginPath(); C.ellipse(a, y + 138 + rand() * 18, 2 + rand() * 7, 2 + rand() * 5, 0, 0, 7); C.fill(); C.fillRect(a, y + 140, 1.5, 20); }
  });
  POSTERS.forEach(([a, b, bg, fg], i) => {
    const x = i * 128, y = 2240;
    C.fillStyle = bg; C.fillRect(x, y, 128, 160);
    text(C, a, x + 64, y + 36, 34, 116, HI, fg); text(C, b, x + 64, y + 72, 20, 112, HI, fg);
    C.fillStyle = fg; C.globalAlpha = .75; C.fillRect(x + 10, y + 90, 108, 3); for (let k = 0; k < 4; k++) C.fillRect(x + 14, y + 102 + k * 9, 60 + rand() * 38, 3.5); C.fillRect(x + 6, y + 140, 116, 13); C.globalAlpha = 1;
    age(C, x, y, 128, 160, 1.1);
    C.fillStyle = '#a49b8a'; C.beginPath(); C.moveTo(x + 128, y + 160); C.lineTo(x + 128 - rand() * 60, y + 160); C.lineTo(x + 128, y + 160 - rand() * 50); C.fill();
  });
  FLEX.forEach(([a, b, c, g0, g1, fg], i) => {
    const x = i * 256, y = 2400, g = C.createLinearGradient(x, y, x + 256, y + 160);
    if (i === 6) {   // barricade sheet
      // the metro works' sheets are plain turquoise with a dark green band and a yellow and black foot (pictures of 2021 to 2026)
      C.fillStyle = '#2f9c9b'; C.fillRect(x, y, 256, 160); C.fillStyle = '#0f4a3a'; C.fillRect(x, y, 256, 30);
      text(C, a, x + 128, y + 70, 36, 236, HI, '#b3161b'); text(C, b, x + 128, y + 98, 17, 220, EN, '#0f3a2e'); text(C, c, x + 128, y + 124, 22, 220, HI, '#f4f5f1');
      C.fillStyle = '#e9b81f'; C.fillRect(x, y + 142, 256, 18); C.fillStyle = '#1b1b1a'; for (let k = 0; k < 256; k += 32) { C.beginPath(); C.moveTo(x + k, y + 160); C.lineTo(x + k + 16, y + 160); C.lineTo(x + k + 32, y + 142); C.lineTo(x + k + 16, y + 142); C.fill(); }
      for (let k = 0; k < 256; k += 16) { C.fillStyle = 'rgba(0,0,0,.1)'; C.fillRect(x + k, y, 3, 160); }
      age(C, x, y, 256, 160, 1.6); return;
    }
    if (i === 7) {   // covered drain: four whole concrete slabs, one missing, one broken
      C.fillStyle = '#1b1a16'; C.fillRect(x, y, 256, 160);
      for (let k = 0; k < 6; k++) {
        if (k === 4) { C.fillStyle = '#23261c'; C.fillRect(x + k * 43, y + 16, 40, 128); C.fillStyle = 'rgba(190,190,180,.6)'; C.fillRect(x + k * 43 + 9, y + 60, 9, 6); C.fillStyle = 'rgba(40,90,190,.7)'; C.fillRect(x + k * 43 + 20, y + 90, 11, 7); continue; }
        const v = 112 + rand() * 38; C.fillStyle = `rgb(${v},${v - 5},${v - 17})`; C.fillRect(x + k * 43 + 1, y + 5 + rand() * 7, 40, 146);
        for (let q = 0; q < 40; q++) { C.fillStyle = `rgba(${rand() < .5 ? 60 : 180},${rand() < .5 ? 54 : 170},50,.16)`; C.fillRect(x + k * 43 + 1 + rand() * 36, y + 8 + rand() * 140, 1 + rand() * 7, 1 + rand() * 7); }
      }
      C.fillStyle = '#fff2d6'; C.fillRect(x, y, 14, 16);   // the LED face of the street lamps
      C.fillStyle = '#1b1a16'; C.beginPath(); C.moveTo(x + 216, y + 160); C.lineTo(x + 240, y + 160); C.lineTo(x + 219, y + 118); C.fill();
      return;
    }
    g.addColorStop(0, g0); g.addColorStop(1, g1); C.fillStyle = g; C.fillRect(x, y, 256, 160);
    C.fillStyle = 'rgba(255,255,255,.17)'; C.beginPath(); C.arc(x + 210, y + 60, 60, 0, 7); C.fill();
    text(C, a, x + 128, y + 44, 46, 240, HI, fg); text(C, b, x + 128, y + 88, 25, 236, HI, fg); text(C, c, x + 128, y + 134, 21, 236, HI, fg);
    age(C, x, y, 256, 160, .8);
  });
  for (let i = 0; i < 16; i++) paintBoard(C, 64 + i, (i % 4) * 512, 2560 + Math.floor(i / 4) * ROW, 512, ROW, .5 + (i * 7 % 5) * .28);
}

// One material for every near tile. White vertices are backlit after dark; a tint below white is paint or paper.
export function signMaterial({ low = false } = {}) {
  const c = document.createElement('canvas'), k = low ? .5 : 1;
  c.width = W * k; c.height = H * k;
  const C = c.getContext('2d'); C.scale(k, k); seed = 7; paintAll(C);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = low ? 2 : 8;
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: .72, side: THREE.DoubleSide });
  mat.name = 'street signs';
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(.97, vColor.b);');
  };
  mat.customProgramCacheKey = () => 'street-signs';
  return mat;
}

// The Boring Road kit's atlas arrives with real shops' and coaching brands' names printed on it. Repaint those
// rectangles with this file's businesses; the road signs, college gates and building names stay.
export function renameKitSigns(texture, rects) {
  const source = texture.image, c = document.createElement('canvas');
  c.width = source.width; c.height = source.height;
  const C = c.getContext('2d'); C.drawImage(source, 0, 0);
  const px = ([a, b, d, e]) => [Math.round(a * c.width), Math.round(b * c.height), Math.round((d - a) * c.width), Math.round((e - b) * c.height)];
  const k = c.width / 2048;
  let board = 0, banner = 0;
  for (const [id, r] of Object.entries(rects)) id.startsWith('s_') ? paintBoard(C, (board++ * 5 + 3) % 64, ...px(r), .5) : paintHoarding(C, banner++, ...px(r));
  paintBoard(C, 27, 0, 256 * k, 512 * k, 160 * k, .3);       // the mall's anchor shop
  paintBoard(C, 28, 1024 * k, 448 * k, 1024 * k, 256 * k, .3); // the sweet shop
  paintBoard(C, 52, 1024 * k, 0, 1024 * k, 192 * k, .3);      // the two cafes
  paintBoard(C, 35, 0, 448 * k, 1024 * k, 256 * k, .3);
  const t = new THREE.CanvasTexture(c);
  for (const key of ['colorSpace', 'flipY', 'wrapS', 'wrapT', 'anisotropy', 'minFilter', 'magFilter', 'channel']) t[key] = texture[key];
  return t;
}

// Boards of mapped businesses keep their place on the wall but carry an invented name of the same trade; schools,
// hospitals, temples, offices of state and stations keep the name the city knows them by.
const POI_TRADE = [
  [/hospital|pharmacy|clinic|doctors|dentist|chemist|medical|optician|laboratory/, 'medical'], [/mobile|electronics|computer|telecom/, 'mobile'],
  [/restaurant|fast_food|cafe|sweets|confectionery|bakery|food|dairy|ice_cream|butcher|seafood|bar|pub/, 'food'], [/books|stationery|copyshop|tutor|training|prep_school|coaching|educational/, 'books'],
  [/clothes|fashion|shoes|tailor|fabric|boutique|laundry|bag|department|mall/, 'cloth'], [/hardware|paint|electrical|building|trade|bathroom|doityourself|bank|atm|insurance|company/, 'hardware'],
  [/furniture|interior|bed|carpet/, 'furniture'], [/car|motorcycle|bicycle|tyre|fuel/, 'tyre'], [/travel|hotel|guest_house|hostel/, 'travel'], [/greengrocer|fruit/, 'veg'], [/supermarket|convenience|general|kirana|grocery|wholesale/, 'kirana'],
];
const PRIVATE = /^(bank|atm|fuel|restaurant|fast_food|cafe|bar|pub|food_court|ice_cream|pharmacy|clinic|doctors|dentist|car_wash|car_rental|hotel|guest_house|hostel|motel|apartment|bureau_de_change|payment_centre|money_transfer|coaching|training|prep_school|language_school|driving_school|studio|events_venue|internet_cafe)$/;
const PUBLIC_HOSPITAL = /medical college|PMCH|NMCH|IGIMS|AIIMS|indira|इन्दिरा|kurji holy|mahavir|unani|rajendra|sadar|government|ESIC|railway/i;
const COACHING = /class(es)?\b|coaching|institute of (english|banking)|academy|tutorial|vidyapeeth|iit|neet|upsc|bpsc/i, PARTY = /suraa?j|\b(bjp|rjd|jdu|jd\(u\)|congress|ljp|cpi|aap|party|morcha)\b/i;
export function boardForPoi(p, i) {
  const name = p.n || '', v = String(p.v || '');
  const own = p.k === 'shop' || (p.k === 'office' && !/government|administrative|diplomatic/.test(v)) || PRIVATE.test(v) || (v === 'hospital' && !PUBLIC_HOSPITAL.test(name)) || COACHING.test(name) || PARTY.test(name);
  if (!own) return -1;
  const trade = COACHING.test(name) ? 'books' : (POI_TRADE.find(([re]) => re.test(v)) || [])[1];
  const list = BOARD_TRADES.map((t, k) => [t, k]).filter(([t]) => t === trade || !trade);
  return list[(i * 7 + name.length) % list.length][1];
}
