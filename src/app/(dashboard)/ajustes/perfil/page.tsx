import type { Metadata } from "next";
import { ProfileForm } from "@/components/profile-form";
import { FormProfileProvider } from "@/context/form-profile-context";
import { toProfileValues } from "@/lib/profile";
import { requireOnboardedUser } from "@/lib/session";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  return (
    <FormProfileProvider initial={toProfileValues(await requireOnboardedUser())}>
      <ProfileForm />
    </FormProfileProvider>
  );
}
