/* Historique des mises à jour affiché par le bouton « Nouveautés ». Le plus récent en premier.
   n = numéro de mise à jour ; chaque texte existe en français, anglais et polonais. */
(function (root) {
  const N = [
    { n: 9, d: "2026-11-28", t: ["Thèmes, nouveautés et affichage ordinateur", "Themes, what's new and desktop display", "Motywy, nowości i widok na komputerze"], i: [
      ["🎨", "Le bouton thème ouvre une petite liste : 6 nouveaux thèmes (Minuit, Océan, Forêt, Abricot, Lavande, Café) en plus de Auto, Clair et Sombre.", "The theme button now opens a small list: 6 new themes (Midnight, Ocean, Forest, Apricot, Lavender, Coffee) besides Auto, Light and Dark.", "Przycisk motywu otwiera małą listę: 6 nowych motywów (Północ, Ocean, Las, Morela, Lawenda, Kawa) oprócz Auto, Jasny i Ciemny."],
      ["✨", "Nouveau bouton « Nouveautés » : à chaque mise à jour, ce qui change s'affiche ici, dans une fenêtre qui survole l'application.", "New “What's new” button: after each update, what changed shows up here in a window over the app.", "Nowy przycisk „Nowości”: po każdej aktualizacji tutaj pojawia się lista zmian w oknie nad aplikacją."],
      ["🖥", "Affichage ordinateur revu : menu latéral plus compact, import de fichier plus clair, tableaux mieux ajustés.", "Desktop display reviewed: more compact side menu, clearer file import, better fitting tables.", "Poprawiony widok na komputerze: bardziej zwarte menu, czytelniejszy import pliku, lepiej dopasowane tabele."],
      ["💻", "L'application est faite pour le téléphone comme pour le PC : les textes ne parlent plus seulement de téléphone.", "The app is made for phone and PC alike: texts no longer talk only about phones.", "Aplikacja działa na telefonie i na komputerze: teksty nie mówią już tylko o telefonie."]] },
    { n: 8, d: "2026-11-28", t: ["Mode Simple dans la barre, feuille plus pratique", "Simple mode in the bar, handier sheet", "Tryb Prosty na pasku, wygodniejszy arkusz"], i: [
      ["⇄", "Le bouton Simple / Avancé est maintenant en haut, à côté du « ? » d'aide.", "The Simple / Advanced button is now at the top, next to the “?” help button.", "Przycisk Prosty / Zaawansowany jest teraz u góry, obok „?” pomocy."],
      ["☑", "Sur la feuille PDF, la case à cocher est au début de la ligne (COCHER, N°, LIT…). REFUS / NPD n'a pas bougé.", "On the PDF sheet, the tick box is at the start of the row (DONE, ROOM, BED…). REFUSED / DND did not move.", "Na arkuszu PDF pole wyboru jest na początku wiersza (ZROBIONE, NR, ŁÓŻKO…). ODMOWA / NPD bez zmian."]] },
    { n: 7, d: "2026-11-28", t: ["Mode Simple et aide", "Simple mode and help", "Tryb Prosty i pomoc"], i: [
      ["🧭", "Mode Simple : un seul écran guidé (équipe, fichier PDF, Strict ou Flexible, PC) puis la répartition se génère.", "Simple mode: one guided screen (team, PDF file, Strict or Flexible, PC) then the distribution is generated.", "Tryb Prosty: jeden prowadzony ekran (zespół, plik PDF, Ścisły lub Elastyczny, PC), potem podział się generuje."],
      ["❓", "Bouton « ? » : explique comment l'application fonctionne, en français, anglais et polonais.", "“?” button: explains how the app works, in French, English and Polish.", "Przycisk „?”: wyjaśnia, jak działa aplikacja, po francusku, angielsku i polsku."]] },
    { n: 6, d: "2026-11-28", t: ["Réglages et exclusions plus lisibles", "Clearer settings and exclusions", "Czytelniejsze ustawienia i wykluczenia"], i: [
      ["🔤", "Le menu de langue de chaque feuille est plus petit et aligné pour tout le monde.", "Each sheet's language menu is smaller and aligned for everyone.", "Menu języka każdego arkusza jest mniejsze i wyrównane dla wszystkich."],
      ["⭕", "Les chambres exclues sont affichées dans des ronds.", "Excluded rooms are shown in circles.", "Wyłączone pokoje są pokazane w kółkach."],
      ["🛏", "Nouvelle option (désactivée par défaut) : choisir Twin ou DBL aussi sur les étages 2 et 3.", "New option (off by default): choose Twin or DBL on floors 2 and 3 as well.", "Nowa opcja (domyślnie wyłączona): wybór Twin lub DBL także na piętrach 2 i 3."]] },
    { n: 5, d: "2026-11-27", t: ["PC = PC", "PC = PC", "PC = PC"], i: [
      ["🧹", "Le mot « PC » reste « PC » dans toutes les langues, comme dans l'équipe.", "The word “PC” stays “PC” in every language, as in the team.", "Słowo „PC” zostaje „PC” we wszystkich językach, tak jak w zespole."]] },
    { n: 4, d: "2026-11-27", t: ["Tâches du PC prêtes à l'emploi", "Ready-made PC tasks", "Gotowe zadania PC"], i: [
      ["📝", "Les tâches habituelles du PC (accueil, aspirateur, toilettes, ascenseurs…) sont ajoutées une seule fois, sans rien retirer.", "The usual PC tasks (reception, vacuum, toilets, lifts…) are added once, nothing removed.", "Zwykłe zadania PC (recepcja, odkurzanie, toalety, windy…) zostały dodane jednorazowo, nic nie usunięto."]] },
    { n: 3, d: "2026-11-27", t: ["Langues de l'application et étage prioritaire", "App languages and priority floor", "Języki aplikacji i piętro priorytetowe"], i: [
      ["🌍", "L'application existe en français, anglais et polonais (Paramètres › Apparence).", "The app is available in French, English and Polish (Settings › Appearance).", "Aplikacja jest po francusku, angielsku i polsku (Ustawienia › Wygląd)."],
      ["🏢", "Étage prioritaire (facultatif) pour une personne : préférence douce, l'équité reste prioritaire.", "Priority floor (optional) for a person: a soft preference, fairness still comes first.", "Piętro priorytetowe (opcjonalne) dla osoby: miękka preferencja, sprawiedliwość nadal ważniejsza."],
      ["📋", "Strict et Flexible l'un sous l'autre, tâches du PC une par ligne, logos mieux centrés.", "Strict and Flexible one under the other, PC tasks one per line, better centred logos.", "Ścisły i Elastyczny jeden pod drugim, zadania PC po jednym w wierszu, lepiej wycentrowane logo."]] },
    { n: 2, d: "2026-11-26", t: ["Langue des feuilles et déplacement de chambres", "Sheet language and moving rooms", "Język arkuszy i przenoszenie pokoi"], i: [
      ["📄", "Choix FR / EN de la feuille pour chaque personne, mémorisé.", "FR / EN choice for each person's sheet, remembered.", "Wybór FR / EN arkusza dla każdej osoby, zapamiętany."],
      ["↔", "Déplacer plusieurs chambres d'une personne à une autre avant de valider.", "Move several rooms from one person to another before validating.", "Przenoszenie kilku pokoi od jednej osoby do drugiej przed zatwierdzeniem."],
      ["✍", "Nouvelle colonne « REFUS / NPD » sur la feuille.", "New “REFUSED / DND” column on the sheet.", "Nowa kolumna „ODMOWA / NPD” na arkuszu."]] },
    { n: 1, d: "2026-11-26", t: ["Confirmation des exclusions", "Exclusion confirmation", "Potwierdzanie wykluczeń"], i: [
      ["✔", "Les boutons pour confirmer une chambre exclue s'affichent bien, et la barre du bas ne cache plus le bouton Annuler.", "The buttons to confirm an excluded room now show up, and the bottom bar no longer hides the Cancel button.", "Przyciski potwierdzania wyłączonego pokoju są widoczne, a dolny pasek nie zasłania już przycisku Anuluj."]] },
  ];
  root.FDC_NEWS = N;
  if (typeof module !== "undefined" && module.exports) module.exports = N;
})(typeof self !== "undefined" ? self : globalThis);
