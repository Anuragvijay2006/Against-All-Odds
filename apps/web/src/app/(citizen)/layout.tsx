import { CitizenShellChrome } from "@/components/CitizenShellChrome";
import { CitizenProvider } from "@/lib/citizenContext";

export default function CitizenLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CitizenProvider>
      <CitizenShellChrome>{children}</CitizenShellChrome>
    </CitizenProvider>
  );
}
