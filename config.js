/* Projet Supabase du planning. Ces deux valeurs sont publiques par nature :
   la sécurité (paie, modifications) est assurée par les règles de la base. */
window.PLANNING_CONFIG = {
  url: "https://cohfjmrrxnshiayfbdzg.supabase.co",
  anonKey: "sb_publishable_x1NmoCgYXlN47JaIWebnVA_JZX8pIlE",
  vapidPublic: "BC46808phsiyu6GZ2GWZsyB_Dgd77XyxyeBXwA3Ju1pnk6uPXVTTD2OfufMdUJbkuSv0jQ1t1jYnlvuQZUG86GE",  // clé publique des notifications (la clé privée reste dans la base)
  responsableId: "e5"   // Jeremy : caché dans « Je suis… » pour l'équipe, choisi d'office quand il est connecté
};
