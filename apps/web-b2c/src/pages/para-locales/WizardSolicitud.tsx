import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";
import { VenueInquiry } from "@/components/prelaunch/PublicInquiry";
import { isProposalType, proposals, type VenueDraft, type ProposalType } from "@/components/prelaunch/proposals";

export default function WizardSolicitud() {
  const [query] = useSearchParams();
  const type = query.get("tipo");
  const selected = isProposalType(type) ? type : undefined;
  const proposal = selected && proposals[selected];
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(selected);
  const [drafts, setDrafts] = useState<Partial<Record<ProposalType, VenueDraft>>>({});

  useEffect(() => {
    if (previous.current !== selected) {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
      previous.current = selected;
    }
  }, [selected]);

  return <PublicLayout page="lead" title={proposal?.title ?? "Sumar mi local"}>
    <section className="tf-page r4"><div className={proposal ? "tf-wrap proposal-form-wrap" : "tf-wrap"}>
      <Link className="tf-back" to={proposal ? "/para-locales/solicitud" : "/informacion"}>
        {proposal ? "Cambiar tipo de propuesta" : "Volver a Información"}
      </Link>
      <header className={proposal ? "proposal-heading" : "r4-heading"}>
        {proposal && <img src={proposal.image} alt="" />}
        <h1 ref={heading} tabIndex={-1}>{proposal?.title ?? "¿Qué querés sumar a TAIRET?"}</h1>
        {!proposal && <p>Elegí el tipo de propuesta para empezar.</p>}
      </header>
      {selected ? <VenueInquiry key={selected} type={selected} draft={drafts[selected]}
        onDraft={data => setDrafts(previous => ({ ...previous, [selected]: data }))} /> :
        <nav className="proposal-options" aria-label="Tipo de propuesta">
          {Object.entries(proposals).map(([key, item]) =>
            <Link key={key} to={"?tipo=" + key}>
              <img src={item.image} alt="" />
              <div><strong>{item.category}</strong><span>{item.description}</span></div>
              <ArrowUpRight aria-hidden="true" size={20} />
            </Link>)}
        </nav>}
    </div></section>
  </PublicLayout>;
}
