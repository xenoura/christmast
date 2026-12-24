// Ordem fixa escolhida: a faixa 1 é tocada primeiro, depois a 2, e assim por diante.
// src: ficheiro local em assets/audio/music/ (uso offline).
// embedId: ID de faixa do Spotify para um embed de 30 s (opcional, só se for preenchido).
// Pesquisa de faixas e Web Playback SDK são feitos em /game/music quando há login Spotify.
export const MUSIC_SUGGESTIONS = [
  { title: "Last Christmas", artist: "Wham!", src: "/assets/audio/music/01-last-christmas.mp3", embedId: "" },
  { title: "All I Want for Christmas Is You", artist: "Mariah Carey", src: "/assets/audio/music/02-all-i-want-for-christmas.mp3", embedId: "" },
  { title: "Jingle Bell Rock", artist: "Bobby Helms", src: "/assets/audio/music/03-jingle-bell-rock.mp3", embedId: "" },
  { title: "Rockin' Around the Christmas Tree", artist: "Brenda Lee", src: "/assets/audio/music/04-rockin-around-the-christmas-tree.mp3", embedId: "" },
  { title: "Let It Snow! Let It Snow! Let It Snow!", artist: "Dean Martin", src: "/assets/audio/music/05-let-it-snow.mp3", embedId: "" },
  { title: "It's the Most Wonderful Time of the Year", artist: "Andy Williams", src: "/assets/audio/music/06-most-wonderful-time-of-the-year.mp3", embedId: "" },
  { title: "Um Grande, Grande Amor", artist: "José Cid", src: "/assets/audio/music/07-um-grande-grande-amor.mp3", embedId: "" },
];
