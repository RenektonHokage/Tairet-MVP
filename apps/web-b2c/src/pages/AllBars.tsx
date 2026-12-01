import VenueCatalog from "@/components/discovery/VenueCatalog";

export default function AllBars({ cityOnly = false }: { cityOnly?: boolean }) {
  return <VenueCatalog kind="bar" cityOnly={cityOnly} />;
}
