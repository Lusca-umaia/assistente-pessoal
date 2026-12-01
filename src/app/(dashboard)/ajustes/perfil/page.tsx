import type { Metadata } from "next";
import { ProfileForm } from "@/features/settings/profile-form";
import { toProfileValues } from "@/lib/profile";
import { requireOnboardedUser } from "@/lib/session";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  return <ProfileForm initial={toProfileValues(await requireOnboardedUser())} />;
}
