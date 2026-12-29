// Made by tools/osm/place-police-stations.mjs. City frame metres: (x, z) is the middle of the gate, the plot reaches `d` metres
// behind it and is `w` wide, yaw turns the model's +z to the street. `clear`: centres of the mapped houses that give way, and how far each of them reaches.
// Points from OpenStreetMap ('osm', ODbL) and Overture Maps ('overture'); 'near' stands by its street address only.
// Pure data: landmark-patch.js reads it inside the street worker.
export const POLICE_PLOTS = [
  { id: 'kotwali', n: 'Kotwali', hi: 'कोतवाली', x: -1021.2, z: -610.9, yaw: 2.9311, w: 22, d: 20, src: 'overture', clear: [[-1029.8,-591.7,6]] },
  { id: 'gandhi-maidan', n: 'Gandhi Maidan', hi: 'गांधी मैदान', x: -479.6, z: 836.3, yaw: 2.7643, w: 22, d: 20, src: 'osm', clear: [[-488.3,853.9,23.6]] },
  { id: 'pirbahore', n: 'Pirbahore', hi: 'पीरबहोर', x: -25.1, z: 1542.1, yaw: -1.255, w: 18, d: 17, src: 'osm', clear: [] },
  { id: 'kadamkuan', n: 'Kadamkuan', hi: 'कदमकुआँ', x: -1457.5, z: 2811.6, yaw: -1.3672, w: 22, d: 20, src: 'osm', clear: [] },
  { id: 'kankarbagh', n: 'Kankarbagh', hi: 'कंकड़बाग', x: -2400.1, z: 1602.4, yaw: 1.5126, w: 22, d: 20, src: 'osm', clear: [[-2409.8,1608.1,10.2]] },
  { id: 'patrakar-nagar', n: 'Patrakar Nagar', hi: 'पत्रकार नगर', x: -3369.2, z: 1995.5, yaw: -0.1263, w: 22, d: 20, src: 'osm', clear: [[-3364.1,1991.1,3.6],[-3362.8,1977.1,12.6]] },
  { id: 'agam-kuan', n: 'Agam Kuan', hi: 'अगमकुआँ', x: -3372, z: 2966.9, yaw: -0.2993, w: 22, d: 20, src: 'osm', clear: [[-3359.9,2959.6,11.2]] },
  { id: 'bahadurpur', n: 'Bahadurpur', hi: 'बहादुरपुर', x: -1530.9, z: 3605.7, yaw: -0.1107, w: 18, d: 17, src: 'overture', clear: [[-1524.6,3585.4,6.5]] },
  { id: 'sultanganj', n: 'Sultanganj', hi: 'सुल्तानगंज', x: -448.5, z: 4238.4, yaw: 2.9898, w: 22, d: 20, src: 'overture', clear: [[-445.4,4249,11.7]] },
  { id: 'khajekalan', n: 'Khajekalan', hi: 'खाजेकलाँ', x: -2245.8, z: 8254.7, yaw: 1.3457, w: 22, d: 20, src: 'overture', clear: [[-2252.3,8254.9,5.3]] },
  { id: 'chowk', n: 'Patna City Chowk', hi: 'पटना सिटी चौक', x: -2581.8, z: 9279.5, yaw: -1.8506, w: 15, d: 17, src: 'overture', clear: [[-2570.8,9275.1,8.6],[-2577.1,9286.1,4.5],[-2566.4,9285.4,9.6],[-2580,9292.9,6.3]] },
  { id: 'malsalami', n: 'Malsalami', hi: 'मालसलामी', x: -3526.4, z: 9806.4, yaw: -2.3321, w: 22, d: 20, src: 'overture', clear: [[-3515.4,9816.3,11.5],[-3527.9,9816.9,5.4]] },
  { id: 'mehdiganj', n: 'Mehdiganj', hi: 'मेहदीगंज', x: -3419.8, z: 6761.7, yaw: 2.5297, w: 22, d: 20, src: 'overture', clear: [[-3421.1,6771.4,8.5],[-3426.5,6761.7,4.8]] },
  { id: 'bypass', n: 'Bypass', hi: 'बाईपास', x: -4392.5, z: 8099.7, yaw: -0.405, w: 15, d: 17, src: 'overture', clear: [] },
  { id: 'ram-krishna-nagar', n: 'Ram Krishna Nagar', hi: 'रामकृष्ण नगर', x: -4537.7, z: 349.9, yaw: 0.1024, w: 22, d: 20, src: 'overture', clear: [] },
  { id: 'jakkanpur', n: 'Jakkanpur', hi: 'जक्कनपुर', x: -2766.8, z: -348.6, yaw: -0.255, w: 22, d: 20, src: 'overture', clear: [[-2757.6,-360.4,3.7],[-2758.3,-368.2,9.4]] },
  { id: 'gardanibagh', n: 'Gardanibagh', hi: 'गर्दनीबाग', x: -2709.8, z: -2248.7, yaw: -1.1364, w: 22, d: 20, src: 'overture', clear: [] },
  { id: 'sachivalaya', n: 'Sachivalaya', hi: 'सचिवालय', x: -2269.8, z: -1789.9, yaw: -1.882, w: 22, d: 20, src: 'overture', clear: [] },
  { id: 'shastri-nagar', n: 'Shastri Nagar', hi: 'शास्त्री नगर', x: -1189.8, z: -4353.8, yaw: 1.3899, w: 18, d: 17, src: 'overture', clear: [[-1206.3,-4357.1,11.6],[-1195.2,-4350,5.4]] },
  { id: 'sk-puri', n: 'Sri Krishna Puri', hi: 'श्रीकृष्णापुरी', x: -110.9, z: -2982.2, yaw: 0.8721, w: 22, d: 20, src: 'osm', clear: [] },
  { id: 'buddha-colony', n: 'Buddha Colony', hi: 'बुद्धा कॉलोनी', x: 386.7, z: -1410.3, yaw: 1.5321, w: 22, d: 20, src: 'near', clear: [[370.3,-1412.2,16.5]] },
  { id: 'patliputra', n: 'Patliputra', hi: 'पाटलिपुत्र', x: 1047.4, z: -3867.8, yaw: -2.5137, w: 15, d: 17, src: 'osm', clear: [[1064.4,-3847.5,10.9]] },
  { id: 'nehru-nagar', n: 'Nehru Nagar', hi: 'नेहरू नगर', x: 803.8, z: -2573.2, yaw: -1.9595, w: 15, d: 17, src: 'osm', clear: [[826.3,-2568.1,8.7],[814.2,-2570.1,8.3]] },
  { id: 'rajiv-nagar', n: 'Rajiv Nagar', hi: 'राजीव नगर', x: 765.9, z: -5534.1, yaw: -0.1494, w: 22, d: 20, src: 'overture', clear: [] },
  { id: 'digha', n: 'Digha', hi: 'दीघा', x: 3025.6, z: -5892.3, yaw: 1.4964, w: 22, d: 20, src: 'osm', clear: [[3014.8,-5892,10]] },
  { id: 'beur', n: 'Beur', hi: 'बेउर', x: -5251.2, z: -4245.8, yaw: -1.9849, w: 22, d: 20, src: 'osm', clear: [[-5243.6,-4243.7,11.9]] },
  { id: 'phulwari', n: 'Phulwari Sharif', hi: 'फुलवारी शरीफ', x: -4830.5, z: -7186.6, yaw: -1.2779, w: 18, d: 17, src: 'overture', clear: [[-4826.3,-7191.6,6.9]] },
];
