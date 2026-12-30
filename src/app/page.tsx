import { Landing } from '@/components/Landing';
import { TEMPLATES } from '@/lib/templates';
import { shippingProof } from '@/lib/shipping-proof';
import { officeSchema, publicMetadata } from '@/lib/seo';
import './home.css';

export const generateMetadata = () => publicMetadata('/');

export default async function HomePage() {
  const [proof, schema] = await Promise.all([shippingProof(), officeSchema()]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />
      <Landing
        proof={proof}
        partner={process.env.DEUTSCHE_POST_PARTNERSHIP_CONFIRMED === 'true'}
        templateCount={TEMPLATES.length}
      />
    </>
  );
}
