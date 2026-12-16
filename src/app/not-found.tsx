import Link from "next/link";
import { StatusScreen } from "@/components/ui/status-screen";

export default function NotFound() {
  return (
    <StatusScreen
      code="404"
      title="Page introuvable"
      actions={
        <Link href="/accueil" className="btn-primary">
          Retour à l’accueil
        </Link>
      }
    >
      Cette page n’existe pas ou n’est plus disponible.
    </StatusScreen>
  );
}
