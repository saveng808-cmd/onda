// Géneros de Audius, con su nombre en español y el tono de su portada.
const LIST = [
  ['Electronic', 'Electrónica', 262], ['Hip-Hop/Rap', 'Hip-hop', 18], ['Latin', 'Latina', 342], ['House', 'House', 196], ['Techno', 'Techno', 288],
  ['Pop', 'Pop', 324], ['Rock', 'Rock', 4], ['Lo-Fi', 'Lo-fi', 222], ['R&B/Soul', 'R&B y soul', 300], ['Drum & Bass', 'Drum & bass', 142],
  ['Dubstep', 'Dubstep', 168], ['Trap', 'Trap', 272], ['Ambient', 'Ambient', 184], ['Jazz', 'Jazz', 32], ['Reggae', 'Reggae', 112],
  ['Metal', 'Metal', 350], ['Folk', 'Folk', 40], ['Classical', 'Clásica', 208], ['Alternative', 'Alternativa', 152], ['Funk', 'Funk', 24],
];
export const GENRES = LIST.map(([ref, title, h]) => ({ kind: 'genre', ref, title, cover: { big: title, plain: true, h } }));
export const genre = (ref) => GENRES.find((g) => g.ref === ref) ?? { kind: 'genre', ref: '', title: 'Lo más escuchado', cover: { big: 'Lo más escuchado', h: 12 } };
