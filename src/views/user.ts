import type { User } from "~/lib/user";
import { html } from "~/lib/template";
import { richText } from "~/views/rich-text";

const HN_URL = "https://news.ycombinator.com";

export function userContent(user: User) {
  const id = encodeURIComponent(user.id);
  return html`<section class="profile">
    <h1>${user.id}</h1>
    <dl class="user-facts meta">
      <dt>Created:</dt>
      <dd>${user.created}</dd>
      <dt>Karma:</dt>
      <dd>${user.karma}</dd>
    </dl>

    <p class="user-links">
      <a class="text-link" href="${HN_URL}/submitted?id=${id}">submissions</a> /
      <a class="text-link" href="${HN_URL}/threads?id=${id}">comments</a> /
      <a class="text-link" href="${HN_URL}/favorites?id=${id}">favorites</a>
    </p>

    ${richText(user.about, "user-about")}
  </section>`;
}
