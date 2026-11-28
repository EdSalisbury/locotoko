// The items list's view (Show choice, filter, sort, page) lives in its address,
// so a refresh, Back or a bookmark brings the same view back, and Add and Edit
// Item can return to the view they came from.
//
//   /items?show=draft&q=sonic&sort=title&dir=asc&page=2
//
// Defaults are left out, so the navbar's plain /items is the default view.

export const LIST_PATH = "/items";
export const SHOWS = ["all", "draft", "active", "sold", "ended"];
export const DEFAULT_VIEW = Object.freeze({ show: "all", q: "", sort: "updatedAt", dir: "desc", page: 1 });

const first = (value) => (Array.isArray(value) ? value[0] : value);

export const viewFromQuery = (query = {}) => {
  const show = first(query.show);
  const q = first(query.q);
  const sort = first(query.sort);
  const dir = first(query.dir);
  const page = parseInt(first(query.page), 10);
  return {
    show: SHOWS.includes(show) ? show : DEFAULT_VIEW.show,
    q: typeof q === "string" ? q : DEFAULT_VIEW.q,
    // "none": the table's sort was switched off.
    sort: sort === "none" ? null : typeof sort === "string" && sort ? sort : DEFAULT_VIEW.sort,
    dir: dir === "asc" || dir === "desc" ? dir : DEFAULT_VIEW.dir,
    page: Number.isInteger(page) && page > 0 ? page : DEFAULT_VIEW.page,
  };
};

export const queryFromView = (view) => {
  const query = {};
  if (view.show !== DEFAULT_VIEW.show) query.show = view.show;
  if (view.q) query.q = view.q;
  if (view.sort === null) {
    query.sort = "none";
  } else if (view.sort !== DEFAULT_VIEW.sort || view.dir !== DEFAULT_VIEW.dir) {
    query.sort = view.sort;
    query.dir = view.dir;
  }
  if (view.page !== DEFAULT_VIEW.page) query.page = String(view.page);
  return query;
};

export const sameView = (a, b) =>
  a.show === b.show && a.q === b.q && a.sort === b.sort && a.dir === b.dir && a.page === b.page;

// Where Add and Edit Item go back to: the list address they were opened from
// (?back=...), or the default list.
export const returnPath = (route) => {
  const back = first(route.query.back);
  return typeof back === "string" && (back === LIST_PATH || back.startsWith(LIST_PATH + "?")) ? back : LIST_PATH;
};

// Where the list was scrolled to, and which item was opened from it, kept for
// the visit (sessionStorage) so coming back lands at the same spot.
const SPOT_KEY = "locotoko.itemsListSpot";

export const rememberSpot = (fullPath, scrollY, itemId) => {
  try {
    sessionStorage.setItem(SPOT_KEY, JSON.stringify({ fullPath, scrollY, itemId: itemId || null }));
  } catch {
    // Storage full or off: coming back just starts at the top.
  }
};

export const recallSpot = (fullPath) => {
  try {
    const spot = JSON.parse(sessionStorage.getItem(SPOT_KEY) || "null");
    return spot && spot.fullPath === fullPath ? spot : null;
  } catch {
    return null;
  }
};

export default { viewFromQuery, queryFromView, sameView, returnPath, rememberSpot, recallSpot };
