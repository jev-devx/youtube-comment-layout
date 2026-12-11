const getLayout = () => document.getElementById("ycl-sticky-root");

export function ensureLayoutRoot(secondary) {
  let sticky = getLayout();
  if (!sticky) {
    sticky = document.createElement("div");
    sticky.id = "ycl-sticky-root";
    const layout = document.createElement("div");
    layout.id = "ycl-layout-root";
    const side = document.createElement("div");
    side.id = "ycl-side";
    layout.append(side);
    sticky.append(layout);
  }

  if (sticky.parentElement !== secondary) secondary.prepend(sticky);
  return sticky.querySelector("#ycl-side");
}

export function cleanupLayoutRoot(side) {
  side?.closest("#ycl-sticky-root")?.remove();
}
