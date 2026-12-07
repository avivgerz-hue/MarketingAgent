const notes = [
  {
    id: 1,
    title: "Pricing page copy",
    body: "Three plans, one clear free tier. Lead with the outcome.",
    tag: "work",
    when: "Edited 2h ago",
  },
  {
    id: 2,
    title: "Onboarding ideas",
    body: "Show one real example first, then ask for the signup.",
    tag: "ideas",
    when: "Pinned 5h ago",
  },
  {
    id: 3,
    title: "Trip packing list",
    body: "Passport, charger, the good camera, a warm layer.",
    tag: "home",
    when: "Created yesterday",
  },
  {
    id: 4,
    title: "Roadmap review",
    body: "Cut two features, ship the editor rewrite in March.",
    tag: "work",
    when: "Edited yesterday",
  },
  {
    id: 5,
    title: "App name shortlist",
    body: "Fieldnotes, Marginalia, Quire. Check the domains.",
    tag: "ideas",
    when: "Edited 2 days ago",
  },
  {
    id: 6,
    title: "Customer call notes",
    body: "They love the search. Export is the missing piece.",
    tag: "work",
    when: "Created 3 days ago",
  },
  {
    id: 7,
    title: "Weekend plans",
    body: "Market on Saturday, long hike on Sunday if it stays dry.",
    tag: "home",
    when: "Created 4 days ago",
  },
  {
    id: 8,
    title: "Blog post outline",
    body: "Hook, three lessons, one honest mistake, a short ending.",
    tag: "ideas",
    when: "Edited 5 days ago",
  },
  {
    id: 9,
    title: "Hiring scorecard",
    body: "Craft, communication, curiosity. Keep the questions fixed.",
    tag: "work",
    when: "Created last week",
  },
];
const grid = document.getElementById("grid");
const empty = document.getElementById("empty");
const names = { work: "Work", ideas: "Ideas", home: "Home" };
let fresh = null;
function render() {
  const q = document.getElementById("search").value.trim().toLowerCase();
  const shown = notes.filter((n) => !q || `${n.title} ${n.body}`.toLowerCase().includes(q));
  grid.innerHTML = shown
    .map(
      (n) =>
        `<article class="card${n.id === fresh ? " fresh" : ""}" data-id="${n.id}"><span class="tag ${n.tag}">${names[n.tag]}</span><h3>${n.title}</h3><p>${n.body}</p><span class="meta">${n.when}</span></article>`,
    )
    .join("");
  empty.hidden = shown.length > 0;
  document.getElementById("count-all").textContent = String(notes.length);
}
const composer = document.getElementById("composer");
document.getElementById("new-note").addEventListener("click", () => {
  composer.classList.add("open");
  composer.setAttribute("aria-hidden", "false");
  document.getElementById("title").focus();
});
document
  .getElementById("cancel")
  .addEventListener("click", () => composer.classList.remove("open"));
document.getElementById("save").addEventListener("click", () => {
  const title = document.getElementById("title").value.trim() || "Untitled";
  const body = document.getElementById("body").value.trim() || "No details yet.";
  const tag = document.getElementById("tag").value;
  const id = notes.length + 1;
  notes.unshift({ id, title, body, tag, when: "Created just now" });
  fresh = id;
  composer.classList.remove("open");
  document.getElementById("search").value = "";
  render();
  const toast = document.getElementById("toast");
  toast.classList.add("show");
});
document.getElementById("search").addEventListener("input", render);
render();
