import { authPost } from "./authApi";

export default function SignOutButton() {
  return (
    <button
      type="button"
      className="min-h-11 rounded bg-graphite px-4 py-2 text-white"
      onClick={async () => {
        await authPost("/sign-out", {});
        window.location.assign("/login");
      }}
    >
      Sign out
    </button>
  );
}
