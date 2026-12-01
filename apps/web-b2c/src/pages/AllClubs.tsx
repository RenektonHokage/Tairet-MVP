import VenueCatalog from "@/components/discovery/VenueCatalog";

export default function AllClubs({ cityOnly = false }: { cityOnly?: boolean }) {
  return <VenueCatalog kind="club" cityOnly={cityOnly} />;
}
