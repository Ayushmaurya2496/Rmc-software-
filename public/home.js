(function () {
  "use strict";

  var menu = document.querySelector(".save-to-menu");
  if (!menu) return;

  var button = menu.querySelector(".save-to-trigger");

  function setExpanded(expanded) {
    button.setAttribute("aria-expanded", String(expanded));
  }

  function closeMenu() {
    menu.classList.remove("is-open");
    setExpanded(false);
  }

  button.addEventListener("click", function () {
    var expanded = menu.classList.toggle("is-open");
    setExpanded(expanded || menu.matches(":hover"));
  });

  menu.addEventListener("mouseenter", function () {
    setExpanded(true);
  });

  menu.addEventListener("mouseleave", function () {
    if (!menu.classList.contains("is-open")) setExpanded(false);
  });

  menu.addEventListener("focusin", function () {
    menu.classList.add("is-open");
    setExpanded(true);
  });

  menu.addEventListener("focusout", function (event) {
    if (!menu.contains(event.relatedTarget)) closeMenu();
  });

  menu.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeMenu();
      button.focus();
    }
  });

  document.addEventListener("click", function (event) {
    if (!menu.contains(event.target)) closeMenu();
  });

  menu.querySelectorAll(".save-to-options a").forEach(function (link) {
    link.addEventListener("click", closeMenu);
  });
})();
