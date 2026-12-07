/* Renders the site's shared header/footer partials for blog routes.
 *
 * site/_partials is the single source of truth for the chrome. This module only
 * resolves the tokens the Python inliner normally handles, so adding a nav item
 * is still a one-file change. Blog routes get their section row injected by the
 * caller instead of the SECTIONS-generated one.
 */
import headerPartial from '../../site/_partials/header.html?raw';
import footerPartial from '../../site/_partials/footer.html?raw';

type Section = 'home' | 'sound' | 'campaign' | 'toolkit' | 'about' | 'blog';

const CURRENT_RE = /\{\{current:([a-z-]+)\}\}/g;

export function renderHeader(section: Section = 'blog', sectionNav = ''): string {
  return headerPartial
    .replaceAll('{{home_href}}', '/')
    .replace(CURRENT_RE, (_match, key: string) =>
      key === section ? ' aria-current="page"' : '',
    )
    .replace('{{SECTION_NAV}}', sectionNav);
}

export function renderFooter(section: Section = 'blog'): string {
  return footerPartial
    .replaceAll('{{home_link}}', section === 'home' ? '#top' : '/')
    .replaceAll('{{sound_prefix}}', section === 'sound' ? '' : '/sound.html')
    .replaceAll('{{landing}}', section === 'home' ? '' : '/')
    .replaceAll('{{campaign_prefix}}', section === 'campaign' ? '' : '/campaign.html');
}
