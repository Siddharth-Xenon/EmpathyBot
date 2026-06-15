import { redirect } from "next/navigation";

// The landing page now lives at "/". Keep "/welcome" working as a permanent
// redirect so older links and the earlier waitlist URL don't 404.
export default function WelcomeRedirect() {
  redirect("/");
}
