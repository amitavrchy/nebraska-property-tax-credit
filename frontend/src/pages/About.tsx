import { About } from '../kit/about';
import { APP } from '../types';

export default () => <About app={APP} stack="A React website, a Flutter app for Android and iPhone, and a NestJS API on PostgreSQL. All three are tested, and every rate is stored with its tax year and source."
  what={<p>Nebraska returns part of the property tax people pay, but some of it only to those who file a separate form. This app works out the amount, fills the state's own PDF form, and follows the claim until it is paid. CPA firms can do it for many clients at once.</p>}
  real={['Estimates for tax years 2022 to 2026, from rates published by the Nebraska Department of Revenue', 'The filled Form PTC or PTCX, made from the official PDF', 'Reading amounts from a photo of a tax statement', 'The homestead exemption check for all 93 counties']}
  simulated={['Payments. No card is asked for and no money moves', 'Emails and text messages. They are written to a log and never sent', 'The people, parcels and claims in the demo accounts']}
  kept={['Addresses, ID numbers and uploaded files are encrypted', 'An account you create can be downloaded and deleted from the Account page', 'There is no advertising and no tracking']} />;
