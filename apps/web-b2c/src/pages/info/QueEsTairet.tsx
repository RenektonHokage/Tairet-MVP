import { Fragment } from "react";
import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";
import { aboutDescription, aboutHeading, aboutSections } from "../../content/tairet";

export default function QueEsTairet() {
  return <InfoPageLayout page="about" title={aboutHeading} subtitle={aboutDescription}>
    {aboutSections.map(section => <section className="r4-prose-band" key={section.title}>
      <h2>{section.title}</h2>
      <div>
        {section.paragraphs.map(text => <p key={text}>{text}</p>)}
        {section.links.map(([href, label], index) => <Fragment key={href}>
          {index > 0 && " · "}<Link to={href}>{label}</Link>
        </Fragment>)}
      </div>
    </section>)}
  </InfoPageLayout>;
}
