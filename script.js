const API = "https://api.utdanning.no/finnlarebedrift";
const counties = [
  ["03", "Oslo"],
  ["11", "Rogaland"],
  ["15", "Møre og Romsdal"],
  ["18", "Nordland"],
  ["31", "Østfold"],
  ["32", "Akershus"],
  ["33", "Buskerud"],
  ["34", "Innlandet"],
  ["39", "Vestfold"],
  ["40", "Telemark"],
  ["42", "Agder"],
  ["46", "Vestland"],
  ["50", "Trøndelag"],
  ["55", "Troms"],
  ["56", "Finnmark"],
];
const subjects = [
  "Idrettsfag",
  "Kunst, design og arkitektur",
  "Medier og kommunikasjon",
  "Musikk, dans og drama",
  "Studiespesialisering",
  "Bygg- og anleggsteknikk",
  "Elektro og datateknologi",
  "Frisør, blomster, interiør og eksponeringsdesign",
  "Helse- og oppvekstfag",
  "Håndverk, design og produktutvikling",
  "Informasjonsteknologi og medieproduksjon",
  "Naturbruk",
  "Restaurant- og matfag",
  "Salg, service og reiseliv",
  "Teknologi- og industrifag",
];
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
let apiWorkplaces = [],
  communityWorkplaces = read("communityWorkplaces", []),
  programmeMappings = new Map(),
  tradeTitleByCode = new Map(),
  programmeMappingsLoaded = false,
  apiPage = 0,
  apiTotalPages = 0,
  apiTotalCount = 0,
  apiRequestId = 0,
  apiLoading = false,
  apiFailed = false,
  apiFilterKey = "",
  activeRole = "apprentice",
  currentApply = null,
  activeConversationId = null,
  pendingChatProfileId = null,
  toastTimer;
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function esc(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function norm(s = "") {
  return String(s)
    .toLocaleLowerCase("no-NO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}
subjects.forEach((s, i) => $("#subjectFilter").add(new Option(s, s)));
counties.forEach(([id, name]) => $("#countyFilter").add(new Option(name, id)));
subjects.forEach((s) => $("#profileSubject").add(new Option(s, s)));
counties.forEach(([id, name]) => $("#profileCounty").add(new Option(name, id)));
function unwrap(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["hydra:member", "items", "results", "data", "bedrifter"])
    if (Array.isArray(payload[key])) return payload[key];
  return Object.values(payload).find(Array.isArray) || [];
}
function pick(item, keys, fallback = "") {
  for (const key of keys) {
    const v = item?.[key];
    if (v !== undefined && v !== null && v !== "")
      return typeof v === "object"
        ? v.navn || v.name || v.label || v.title || ""
        : v;
  }
  return fallback;
}
function asWorkplace(item) {
  const county = String(item.forradrfylkenr || "").padStart(2, "0");
  const postings = Array.isArray(item.lareplasser) ? item.lareplasser : [];
  const subject = postings.map((posting) => posting.tittel).filter(Boolean).join(" · ") || "Godkjent lærebedrift";
  const listingSource = postings.map((posting) => posting.kilde).filter(Boolean).join(" · ");
  const org = pick(item, ["orgnr"], "");
  const vacancyCount = postings.reduce((total, posting) => total + (Number(posting.antall_lareplasser) || 0), 0);
  const updated = postings.map((posting) => posting.oppdatert).filter(Boolean).sort().at(-1) || "";
  const programmeCodes = [...new Set([
    ...postings.map((posting) => posting.programomradekode6),
    ...(item.vigo_godkjenninger_m_larling || []),
    ...(item.vigo_godkjenninger_u_larling || []),
  ].filter(Boolean))];
  const hasVacancies = postings.length > 0;
  return {
    name: pick(item, ["navn"], "Lærebedrift"),
    city: "",
    county,
    subject,
    description: hasVacancies
      ? "Godkjent lærebedrift med registrert læreplassutlysning innen " + subject + ". " + (vacancyCount ? "Oppført antall læreplasser: " + vacancyCount + ". " : "") + (updated ? "Sist oppdatert " + new Date(updated).toLocaleDateString("no-NO") + ". " : "") + (listingSource ? "Kilde: " + listingSource + "." : "")
      : "Godkjent lærebedrift i Utdanning.no sitt register. Godkjenning betyr at bedriften kan gi opplæring, men sier ikke om den har en ledig plass nå.",
    source: "approved",
    org,
    url: postings.find((posting) => posting.link)?.link || "https://utdanning.no/finnlarebedrift",
    programmeCodes,
    tradeTitles: postings.map((posting) => posting.tittel).filter(Boolean),
    hasVacancies,
    vacancyCount,
    updated,
    status: hasVacancies ? "Har meldt ledig læreplass" : "Godkjent lærebedrift",
    searchBlob: norm(JSON.stringify(item)),
  };
}
async function loadProgrammeMappings() {
  try {
    const response = await fetch(`${API}/fagvelger`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const tree = await response.json();
    const mappings = new Map(subjects.map((subject) => [subject, { codes: new Set(), titles: new Set() }]));
    const titleByCode = new Map();
    function collect(node) {
      const subject = subjects.find((name) => norm(name) === norm(node.utdanningsprogram_tittel || ""));
      if (subject && node.opplaeringssted === "Bedrift" && node.is_laerefag && !node.utgatt) {
        const mapping = mappings.get(subject);
        if (node.programomradekode6) mapping.codes.add(node.programomradekode6);
        if (node.programomrade_tittel) mapping.titles.add(norm(node.programomrade_tittel));
        if (node.programomradekode6 && node.programomrade_tittel) titleByCode.set(node.programomradekode6, node.programomrade_tittel);
      }
      (node.children || []).forEach(collect);
    }
    tree.forEach(collect);
    programmeMappings = mappings;
    tradeTitleByCode = titleByCode;
    programmeMappingsLoaded = true;
    render();
  } catch (error) {
    console.warn("Utdanning.no fagvelger:", error);
  }
}
async function loadApi({ append = false } = {}) {
  if (append && apiLoading) return;
  if ($("#subjectFilter").value && !programmeMappingsLoaded) await loadProgrammeMappings();
  const subject = $("#subjectFilter").value;
  const filterKey = JSON.stringify([
    $("#searchInput").value.trim(),
    subject,
    $("#countyFilter").value,
    $("#vacancyFilter").value,
  ]);
  if (append && filterKey !== apiFilterKey) {
    loadApi();
    return;
  }
  if (!append) apiFilterKey = filterKey;
  const mapping = subject ? programmeMappings.get(subject) : null;
  if (!append && subject && programmeMappingsLoaded && mapping && mapping.codes.size === 0) {
    apiRequestId++;
    apiWorkplaces = [];
    apiFailed = false;
    apiLoading = false;
    apiPage = 0;
    apiTotalPages = 0;
    apiTotalCount = 0;
    render();
    return;
  }
  const requestId = ++apiRequestId;
  const requestedPage = append ? apiPage + 1 : 1;
  apiLoading = true;
  apiFailed = false;
  if (!append) {
    apiWorkplaces = [];
    apiPage = 0;
    apiTotalPages = 0;
  }
  render();
  const params = new URLSearchParams({
    sporring_type: "bedrifter_godkjente",
    page: String(requestedPage),
    itemsPerPage: "500",
  });
  const query = $("#searchInput").value.trim();
  const county = $("#countyFilter").value;
  if (query) params.set("q", query);
  if (county) params.set("sted", county);
  if (subject && mapping?.codes.size) params.set("fag", [...mapping.codes].join(","));
  if ($("#vacancyFilter").value === "true") params.set("ledig_stilling", "true");
  try {
    const response = await fetch(API + "/bedrift?" + params, {
      headers: { Accept: "application/ld+json, application/json" },
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (requestId !== apiRequestId) return;
    const list = (Array.isArray(data.bedrifter) ? data.bedrifter : unwrap(data)).map(asWorkplace);
    apiWorkplaces = append ? [...apiWorkplaces, ...list] : list;
    apiPage = data.pagination?.current_page || requestedPage;
    apiTotalPages = data.pagination?.total_pages || apiPage;
    apiTotalCount = data.facets?.bedrifter_godkjente ??
      apiTotalPages * (data.pagination?.items_per_page || 500);
    apiFailed = false;
  } catch (error) {
    if (requestId !== apiRequestId) return;
    console.warn("Utdanning.no API:", error);
    if (!append) apiWorkplaces = [];
    apiPage = 0;
    apiTotalPages = 0;
    apiTotalCount = 0;
    apiFailed = true;
  } finally {
    if (requestId === apiRequestId) {
      apiLoading = false;
      render();
    }
  }
}
function filtered() {
  const query = norm($("#searchInput").value.trim()),
    county = $("#countyFilter").value,
    subject = $("#subjectFilter").value;
  const records = [
    ...communityWorkplaces.map((w) => ({ ...w, source: "community" })),
    ...apiWorkplaces,
  ];
  return records.filter((w) => {
    if (county && String(w.county).padStart(2, "0") !== county) return false;
    if ($("#vacancyFilter").value === "true" && w.source === "community" && !w.hasVacancies) return false;
    if (
      query &&
      !norm(
        [w.name, w.city, w.subject, w.description, w.searchBlob].join(" "),
      ).includes(query)
    )
      return false;
    if (subject && !subjectMatch(w, subject)) return false;
    return true;
  });
}
function subjectMatch(w, subject) {
  if (w.source !== "approved") return norm(w.subject || "").includes(norm(subject));
  const mapping = programmeMappings.get(subject);
  if (!mapping) return false;
  if ((w.programmeCodes || []).some((code) => mapping.codes.has(code))) return true;
  return (w.tradeTitles || []).some((title) =>
    [...mapping.titles].some((knownTitle) => norm(title).includes(knownTitle)),
  );
}
function displayTradeNames(workplace) {
  if (workplace.tradeTitles?.length) return workplace.tradeTitles.slice(0, 2).join(" · ");
  return (workplace.programmeCodes || [])
    .map((code) => tradeTitleByCode.get(code))
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ") || "Godkjent lærebedrift";
}
function render() {
  const cards = filtered(),
    saved = read("favorites", []);
  $("#savedCount").textContent = saved.length;
  $("#savedCount").classList.toggle("hidden", saved.length === 0);
  $("#resultCount").textContent =
    `${cards.length} ${cards.length === 1 ? "arbeidsplass" : "arbeidsplasser"}`;
  const context = [
    $("#countyFilter").value
      ? counties.find((x) => x[0] === $("#countyFilter").value)?.[1]
      : "Hele Norge",
    $("#subjectFilter").value,
    $("#vacancyFilter").value === "true" ? "med meldt ledig læreplass" : "godkjente lærebedrifter",
  ].filter(Boolean);
  $("#resultContext").textContent = context.join(" · ");
  const results = $("#results");
  if (!cards.length) {
    const noApi = apiFailed;
    const selectedSubject = $("#subjectFilter").value;
    const mapping = programmeMappings.get(selectedSubject);
    const emptyMessage = apiLoading
      ? "Henter godkjente lærebedrifter fra Utdanning.no …"
      : noApi
      ? "Fikk ikke kontakt med Utdanning.no akkurat nå. Prøv igjen om litt, eller besøk utdanning.no/finnlarebedrift."
      : selectedSubject && !programmeMappingsLoaded
        ? "Fagkoblingen kunne ikke lastes fra Utdanning.no. Prøv igjen om litt."
        : selectedSubject && mapping && mapping.codes.size === 0
          ? `Utdanning.no har ingen aktive lære-fagkoder koblet til ${selectedSubject}.`
          : "Ingen treff på dette søket. Prøv et annet fagområde eller fylke.";
    results.innerHTML = `<div class="empty-state">${esc(emptyMessage)}</div>`;
    $("#loadMoreWrap").classList.add("hidden");
    return;
  }
  results.innerHTML = cards
    .map((w, i) => {
      const isSaved = saved.includes(keyOf(w));
      const live = w.source === "community";
      const location = [w.city, countyName(w.county)]
        .filter((x, i, a) => x && a.indexOf(x) === i)
        .join(", ");
      const sourceLabel = live ? "Egen profil" : "Godkjent lærebedrift";
      const status = live
        ? w.hasVacancies ? "Oppgir ledige læreplasser" : "Profil fra bedriften"
        : w.status || "Godkjent lærebedrift";
      return `<article class="work-card" data-key="${esc(keyOf(w))}" tabindex="0" role="button" aria-label="Se profil for ${esc(w.name)}"><div class="card-top"><div class="company-avatar color-${i % 4}">${esc(w.name.slice(0, 1).toUpperCase())}</div><div style="display:flex;align-items:center"><span class="source-chip ${live ? "live" : ""}">${sourceLabel}</span><button class="favorite-button ${isSaved ? "is-favorite" : ""}" data-favorite="${esc(keyOf(w))}" aria-label="${isSaved ? "Fjern fra" : "Legg til i"} favoritter" type="button">${isSaved ? "♥" : "♡"}</button></div></div><h3>${esc(w.name)}</h3><p class="card-location">⌖ &nbsp;${esc(location || "Norge")}</p><div class="card-tags"><span class="tag">${esc(displayTradeNames(w))}</span></div><div class="card-foot"><span>${esc(status)}</span><span class="card-arrow">↗</span></div></article>`;
    })
    .join("");
  results.querySelectorAll(".work-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-favorite]")) return;
      openDetails(card.dataset.key);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDetails(card.dataset.key);
      }
    });
  });
  results.querySelectorAll("[data-favorite]").forEach((button) =>
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFavorite(button.dataset.favorite);
    }),
  );
  const hasMore = apiPage > 0 && apiPage < apiTotalPages;
  $("#loadMoreWrap").classList.toggle("hidden", !hasMore);
  $("#loadMore").disabled = apiLoading;
  $("#loadMore").innerHTML = apiLoading
    ? 'Laster inn … <span>↓</span>'
    : 'Last inn flere lærebedrifter <span>↓</span>';
  $("#pageInfo").textContent = apiTotalPages
    ? "Viser " + apiWorkplaces.length + " av " + apiTotalCount + " godkjente · side " + apiPage + " av " + apiTotalPages
    : "";
}
function keyOf(w) {
  return w.source === "community"
    ? `c:${w.id}`
    : `a:${w.org || norm(w.name + "-" + w.city)}`;
}
function countyName(id) {
  return counties.find((c) => c[0] === String(id).padStart(2, "0"))?.[1] || "";
}
function toggleFavorite(key) {
  let fav = read("favorites", []);
  fav = fav.includes(key) ? fav.filter((x) => x !== key) : [...fav, key];
  write("favorites", fav);
  render();
  toast(fav.includes(key) ? "Lagt til i favoritter" : "Fjernet fra favoritter");
}
function recordByKey(key) {
  return [...communityWorkplaces, ...apiWorkplaces].find(
    (w) => keyOf(w) === key,
  );
}
function conversationsFor(user) {
  return read("conversations", []).filter(
    (conversation) =>
      conversation.apprenticeId === user.id ||
      conversation.workplaceOwnerId === user.id,
  );
}
function startConversation(profile) {
  const user = read("currentUser", null);
  if (!user) return null;
  if (user.role !== "apprentice") {
    toast("Logg inn som lærling for å starte en samtale");
    return null;
  }
  if (profile.ownerId === user.id) {
    toast("Du kan ikke starte en samtale med din egen bedrift");
    return null;
  }
  const workplaceUser = read("users", []).find(
    (account) => account.id === profile.ownerId && account.role === "workplace",
  );
  if (!workplaceUser) {
    toast("Bedriftseieren må ha en profilkonto før du kan sende melding");
    return null;
  }
  const conversations = read("conversations", []);
  let conversation = conversations.find(
    (item) =>
      item.apprenticeId === user.id &&
      item.workplaceProfileId === profile.id,
  );
  if (!conversation) {
    conversation = {
      id: crypto.randomUUID(),
      apprenticeId: user.id,
      apprenticeEmail: user.email,
      workplaceProfileId: profile.id,
      workplaceOwnerId: profile.ownerId,
      workplaceName: profile.name,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    conversations.push(conversation);
    write("conversations", conversations);
  }
  return conversation;
}
function openChat(conversationId = null) {
  const user = read("currentUser", null);
  if (!user) {
    setRole("apprentice");
    $("#authDialog").showModal();
    toast("Logg inn for å åpne meldingene dine");
    return;
  }
  const conversations = conversationsFor(user);
  activeConversationId =
    conversationId || conversations[0]?.id || null;
  renderChat(user);
  $("#chatDialog").showModal();
}
function renderChat(user = read("currentUser", null)) {
  if (!user) return;
  const conversations = conversationsFor(user).sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
  );
  const list = $("#conversationList");
  if (!conversations.some((conversation) => conversation.id === activeConversationId)) {
    activeConversationId = conversations[0]?.id || null;
  }
  list.innerHTML = conversations.length
    ? conversations.map((conversation) => {
        const lastMessage = conversation.messages.at(-1);
        return `<button class="conversation-row ${conversation.id === activeConversationId ? "active" : ""}" type="button" data-conversation="${esc(conversation.id)}"><strong>${esc(user.role === "workplace" ? conversation.apprenticeEmail : conversation.workplaceName)}</strong><span>${esc(lastMessage?.text || "Samtale startet")}</span></button>`;
      }).join("")
    : '<div class="conversation-list-empty">Du har ingen samtaler ennå.</div>';
  list.querySelectorAll("[data-conversation]").forEach((button) =>
    button.addEventListener("click", () => {
      activeConversationId = button.dataset.conversation;
      renderChat(user);
    }),
  );
  const room = conversations.find((conversation) => conversation.id === activeConversationId);
  const roomHeader = $("#chatRoomHeader");
  const messages = $("#chatMessages");
  const compose = $("#chatCompose");
  if (!room) {
    roomHeader.textContent = "Velg en samtale";
    messages.innerHTML = '<div class="chat-empty">Start en samtale fra profilen til en bedrift med egen profil.</div>';
    compose.classList.add("hidden");
    return;
  }
  compose.classList.remove("hidden");
  roomHeader.innerHTML = `<strong>${esc(user.role === "workplace" ? room.apprenticeEmail : room.workplaceName)}</strong><span>${user.role === "workplace" ? "Lærling" : "Egen bedriftsprofil"}</span>`;
  messages.innerHTML = room.messages.length
    ? room.messages.map((message) => {
        const mine = message.senderId === user.id;
        return `<div class="message-line ${mine ? "mine" : "theirs"}"><div class="message-bubble"><p>${esc(message.text)}</p><time datetime="${esc(message.at)}">${new Date(message.at).toLocaleString("no-NO", { dateStyle: "short", timeStyle: "short" })}</time></div></div>`;
      }).join("")
    : '<div class="chat-empty">Skriv den første meldingen for å starte samtalen.</div>';
  messages.scrollTop = messages.scrollHeight;
}
$("#openChat").addEventListener("click", () => openChat());
$("#chatCompose").addEventListener("submit", (event) => {
  event.preventDefault();
  const user = read("currentUser", null);
  const text = $("#chatText").value.trim();
  if (!user || !activeConversationId || !text) return;
  const conversations = read("conversations", []);
  const conversation = conversations.find(
    (item) =>
      item.id === activeConversationId &&
      (item.apprenticeId === user.id || item.workplaceOwnerId === user.id),
  );
  if (!conversation) {
    toast("Du har ikke tilgang til denne samtalen");
    return;
  }
  conversation.messages.push({
    id: crypto.randomUUID(),
    senderId: user.id,
    senderRole: user.role,
    text,
    at: new Date().toISOString(),
  });
  conversation.updatedAt = new Date().toISOString();
  write("conversations", conversations);
  $("#chatText").value = "";
  renderChat(user);
});
function openDetails(key) {
  const w = recordByKey(key);
  if (!w) return;
  const own = w.source === "community",
    saved = read("favorites", []).includes(key);
  const applicationAction = w.source === "approved"
    ? `<a class="button button-lime" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${w.hasVacancies ? "Åpne utlysning" : "Finn lærebedriften"} <span>↗</span></a>`
    : `<button class="button button-lime" id="applyOpen">Søk med CV <span>↗</span></button>`;
  const contactAction = own
    ? '<button class="button button-dark" id="chatOpen">Send melding <span>↗</span></button>'
    : "";
  $("#detailContent").innerHTML =
    `<div class="detail-hero"><div class="company-avatar">${esc(w.name.slice(0, 1).toUpperCase())}</div><div><h2>${esc(w.name)}</h2><span class="source-chip ${own ? "live" : ""}">${own ? "Egen profil" : "Godkjent lærebedrift"}</span></div></div><div class="detail-body"><p>⌖ &nbsp;${esc([w.city, countyName(w.county)].filter(Boolean).join(", ") || "Norge")}<br>✳ &nbsp;${esc(displayTradeNames(w))}</p><h3>Om arbeidsplassen / godkjenningen</h3><p>${esc(w.description || "Ta kontakt med bedriften for å høre mer om læreplass og opplæring.")}</p><p>${own ? w.hasVacancies ? "Bedriften oppgir at den har ledige læreplasser." : "Profil opprettet av bedriften på Yrko." : w.hasVacancies ? "Godkjent lærebedrift med registrert utlysning. Oppføringen sier ikke nødvendigvis at plassen fortsatt er ledig." : "Godkjent for opplæring. Det betyr ikke nødvendigvis at bedriften har en ledig plass akkurat nå."}</p></div><div class="detail-actions">${applicationAction}${contactAction}<button class="button" id="detailFavorite">${saved ? "♥ Lagret" : "♡ Favoritt"}</button></div>`;
  $("#detailDialog").showModal();
  $("#detailFavorite").addEventListener("click", () => {
    toggleFavorite(key);
    openDetails(key);
  });
  if (w.source !== "approved") {
    $("#applyOpen").addEventListener("click", () => {
      currentApply = w;
      $("#applyTitle").textContent = `Søk hos ${w.name}`;
      $("#detailDialog").close();
      $("#applyDialog").showModal();
    });
  }
  if (own) $("#chatOpen").addEventListener("click", () => {
    const user = read("currentUser", null);
    if (!user) {
      pendingChatProfileId = w.id;
      $("#detailDialog").close();
      setRole("apprentice");
      $("#authDialog").showModal();
      toast("Logg inn som lærling for å sende en melding");
      return;
    }
    const conversation = startConversation(w);
    if (!conversation) return;
    $("#detailDialog").close();
    openChat(conversation.id);
  });
}
$("#filterForm").addEventListener("submit", (e) => {
  e.preventDefault();
  loadApi();
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("#searchInput").addEventListener("input", render);
$("#subjectFilter").addEventListener("change", () => loadApi());
$("#countyFilter").addEventListener("change", () => loadApi());
$("#vacancyFilter").addEventListener("change", () => loadApi());
$("#loadMore").addEventListener("click", () => loadApi({ append: true }));
$("#savedShortcut").addEventListener("click", () => {
  const f = read("favorites", []);
  if (!f.length) {
    toast("Du har ingen favoritter ennå");
    return;
  }
  const wanted = new Set(f);
  const matches = [...communityWorkplaces, ...apiWorkplaces].filter((w) =>
    wanted.has(keyOf(w)),
  );
  $("#searchInput").value = "";
  $("#countyFilter").value = "";
  $("#subjectFilter").value = "";
  $("#vacancyFilter").value = "";
  render();
  $("#results").innerHTML = matches.length
    ? matches
        .map((w) => {
          const k = keyOf(w);
          return `<article class="work-card" data-key="${esc(k)}"><div class="card-top"><div class="company-avatar">${esc(w.name.slice(0, 1))}</div><button class="favorite-button is-favorite" data-favorite="${esc(k)}">♥</button></div><h3>${esc(w.name)}</h3><p class="card-location">⌖ ${esc([w.city, countyName(w.county)].filter(Boolean).join(", "))}</p><div class="card-tags"><span class="tag">${esc(w.subject)}</span></div></article>`;
        })
        .join("")
    : '<div class="empty-state">Favorittene dine er ikke tilgjengelige akkurat nå.</div>';
  $("#resultCount").textContent = `${matches.length} favoritter`;
  $("#results").scrollIntoView({ behavior: "smooth" });
  $("#results")
    .querySelectorAll("[data-favorite]")
    .forEach((b) =>
      b.addEventListener("click", () => toggleFavorite(b.dataset.favorite)),
    );
  $("#results")
    .querySelectorAll(".work-card")
    .forEach((c) =>
      c.addEventListener("click", () => openDetails(c.dataset.key)),
    );
});
function setRole(role) {
  activeRole = role;
  $$(".auth-tabs button").forEach((b) =>
    b.classList.toggle("active", b.dataset.role === role),
  );
  $("#companyNameWrap").classList.toggle("hidden", role !== "workplace");
  $("#profileSubjectWrap").classList.toggle("hidden", role !== "workplace");
  $("#profileCountyWrap").classList.toggle("hidden", role !== "workplace");
  $("#vacancyProfileWrap").classList.toggle("hidden", role !== "workplace");
  $("#companyName").required = role === "workplace";
  $("#authTitle").textContent =
    role === "workplace" ? "Bedriftskonto" : "Logg inn";
  $("#authIntro").textContent =
    role === "workplace"
      ? "Opprett en profil og vis fram arbeidsplassen deres."
      : "Lagre favoritter og hold kontakten med arbeidsplasser.";
}
$$(".auth-tabs button").forEach((b) =>
  b.addEventListener("click", () => setRole(b.dataset.role)),
);
$("#openAuth").addEventListener("click", () => $("#authDialog").showModal());
$("#employerSignup").addEventListener("click", () => {
  setRole("workplace");
  $("#authDialog").showModal();
});
$("#authForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("#authEmail").value.trim().toLowerCase(),
    password = $("#authPassword").value;
  if (password.length < 8) {
    toast("Passordet må ha minst 8 tegn");
    return;
  }
  let users = read("users", []);
  let existing = users.find((u) => u.email === email && u.role === activeRole);
  if (existing && existing.password !== password) {
    toast("E-posten er registrert med et annet passord");
    return;
  }
  if (!existing) {
    existing = {
      id: crypto.randomUUID(),
      email,
      role: activeRole,
      password,
      company: $("#companyName").value.trim(),
    };
    users.push(existing);
    write("users", users);
  }
  write("currentUser", {
    id: existing.id,
    email: existing.email,
    role: existing.role,
    company: existing.company,
  });
  if (
    activeRole === "workplace" &&
    !communityWorkplaces.some((w) => w.ownerId === existing.id)
  ) {
    const entry = {
      id: crypto.randomUUID(),
      ownerId: existing.id,
      name: existing.company,
      city: "",
      county: $("#profileCounty").value,
      subject: $("#profileSubject").value,
      hasVacancies: $("#profileHasVacancies").checked,
      description:
        "Arbeidsplassen har opprettet sin egen profil på Yrko.",
      source: "community",
      status: $("#profileHasVacancies").checked ? "Oppgir ledige læreplasser" : "Egen profil",
    };
    communityWorkplaces.unshift(entry);
    write("communityWorkplaces", communityWorkplaces);
  }
  const profileToMessage = pendingChatProfileId
    ? communityWorkplaces.find((profile) => profile.id === pendingChatProfileId)
    : null;
  pendingChatProfileId = null;
  $("#authDialog").close();
  render();
  toast(
    activeRole === "workplace"
      ? "Bedriftsprofilen er opprettet"
      : "Du er logget inn i prototypen",
  );
  if (profileToMessage && activeRole === "apprentice") {
    const conversation = startConversation(profileToMessage);
    if (conversation) openChat(conversation.id);
  }
});
$("#applyForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const user = read("currentUser", null);
  if (!user) {
    $("#applyDialog").close();
    $("#authDialog").showModal();
    toast("Logg inn før du sender en søknad");
    return;
  }
  const file = $("#cvFile").files[0];
  if (
    !file ||
    (file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf"))
  ) {
    toast("Velg en CV-fil i PDF-format");
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    toast("PDF-filen må være mindre enn 8 MB");
    return;
  }
  const applications = read("applications", []);
  applications.push({
    id: crypto.randomUUID(),
    workplace: currentApply?.name,
    from: user.email,
    message: $("#applyMessage").value,
    filename: file.name,
    size: file.size,
    at: new Date().toISOString(),
    status: "Utkast (kun lagret lokalt)",
  });
  write("applications", applications);
  $("#applyDialog").close();
  $("#applyForm").reset();
  toast("Søknaden er lagret lokalt. Den er ikke sendt til bedriften.");
});
render();
loadProgrammeMappings();
loadApi();
