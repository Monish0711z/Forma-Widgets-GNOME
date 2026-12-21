// SPDX-License-Identifier: GPL-3.0-or-later
export const UPDATE_ASSET = 'forma-widgets@forma.desktop.shell-extension.zip';
export const RELEASE_PAGE = 'https://github.com/Monish0711z/Forma-Widgets-GNOME/releases';
export const RELEASE_API = 'https://api.github.com/repos/Monish0711z/Forma-Widgets-GNOME/releases/latest';

export function releaseInfo(release, installedVersion) {
    if (!release || release.draft || release.prerelease || !/^v[1-9]\d*$/.test(release.tag_name ?? ''))
        throw new Error('The latest release does not have a valid Forma version.');
    const version = Number(release.tag_name.slice(1));
    if (!Number.isSafeInteger(version)) throw new Error('The release version is invalid.');
    if (version <= installedVersion) return {version, newer: false};
    const asset = (release.assets ?? []).filter(item => item.name === UPDATE_ASSET && item.state === 'uploaded');
    if (asset.length !== 1) throw new Error('The release does not have one Forma extension package.');
    const item = asset[0];
    const assetBase = `${RELEASE_PAGE}/download/${release.tag_name}/`;
    const urls = [assetBase + UPDATE_ASSET, assetBase + encodeURIComponent(UPDATE_ASSET)];
    if (!urls.includes(item.browser_download_url) || !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > 20 * 1024 * 1024 || !/^sha256:[0-9a-f]{64}$/i.test(item.digest ?? ''))
        throw new Error('The release package or its checksum is invalid.');
    return {version, newer: true, url: item.browser_download_url, size: item.size, digest: item.digest.slice(7).toLowerCase()};
}

export function validatePackageMetadata(metadata, version, shellVersion) {
    return metadata?.uuid === 'forma-widgets@forma.desktop' && metadata.version === version &&
        Array.isArray(metadata['shell-version']) && metadata['shell-version'].includes(shellVersion);
}
