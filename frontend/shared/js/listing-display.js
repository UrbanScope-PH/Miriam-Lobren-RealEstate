function formatListingPrice(item) {
    const priceNum = Number(item?.price || 0);
    const t = `${item?.title || ''} ${item?.propertyName || ''} ${item?.image_url || ''}`.toLowerCase();
    if (t.includes('suerte') && priceNum === 2500000) {
        return '₱2.50M - ₱3.00M';
    } else if (t.includes('kathleen') && priceNum === 6200000) {
        return '₱6.20M - ₱9.00M';
    } else if (t.includes('liora') && priceNum === 2462400) {
        return '₱2.46M - ₱2.89M';
    } else if (t.includes('airmen') && priceNum === 8900000) {
        return '₱8.90M - ₱9.03M';
    } else if (t.includes('benecia') && priceNum === 9695000) {
        return '₱9.695M';
    } else if (t.includes('amore') && priceNum === 7995000) {
        return '₱7.995M';
    } else if (t.includes('midori') && priceNum === 3140000) {
        return '₱3.14M - ₱3.22M';
    }
    return priceNum > 0 ? '₱' + priceNum.toLocaleString('en-PH') : 'Price on request';
}

const listingCovers = new Set(["AirmenTriplex.WEBP", "LioraHomes.jpg", "amore-facade.jpg", "benecia-facade.jpg", "casasuerte.jpg", "kathleen-facade.jpg", "midori-main.webp"]);
const listingPhotos = new Set(["AirmenTriplex.WEBP", "LioraHomes.jpg", "amore-3rdfloortoilet.jpg", "amore-bedroom1.jpg", "amore-bedroom2.jpg", "amore-carport.jpg", "amore-dining.jpg", "amore-facade.jpg", "amore-famcorner.jpg", "amore-kitchen.jpg", "amore-laundrydeck.jpg", "amore-livingarea.jpg", "amore-masterbedroom.jpg", "amore-mrbath.jpg", "amore-servicearea.jpg", "benecia-1.jpg", "benecia-10.jpg", "benecia-11.jpg", "benecia-12.jpg", "benecia-13.jpg", "benecia-2.jpg", "benecia-3.jpg", "benecia-4.jpg", "benecia-5.jpg", "benecia-6.jpg", "benecia-7.jpg", "benecia-8.jpg", "benecia-9.jpg", "benecia-facade.jpg", "casasuerte-bathroom.jpg", "casasuerte-bedroom1.jpg", "casasuerte-bedroom2.jpg", "casasuerte-dining.jpg", "casasuerte-hallway.jpg", "casasuerte-living.jpg", "casasuerte-service.jpg", "casasuerte.jpg", "kathleen-1.jpg", "kathleen-2.jpg", "kathleen-3.jpg", "kathleen-4.jpg", "kathleen-5.jpg", "kathleen-6.jpg", "kathleen-7.jpg", "kathleen-8.jpg", "kathleen-9.jpg", "kathleen-facade.jpg", "liora-10.jpg", "liora-11.jpg", "liora-12.jpg", "liora-2.jpg", "liora-3.jpg", "liora-4.jpg", "liora-5.jpg", "liora-6.jpg", "liora-7.jpg", "liora-8.jpg", "liora-9.jpg", "midori-bedroom1-2.jpg", "midori-bedroom1-3.jpg", "midori-bedroom1.jpg", "midori-bedroom2-2.jpg", "midori-bedroom2-3.jpg", "midori-bedroom2.jpg", "midori-kitchen-2.jpg", "midori-kitchen.jpg", "midori-living-2.jpg", "midori-living.jpg", "midori-main.webp", "midori-patio.jpg", "midori-toilet.jpg"]);

function listingPreview(src, card = false) {
    if (/^(?:[a-z]+:|\/\/)/i.test(src)) return '';
    const match = /^(.*assets\/images\/)([^/?#]+)$/.exec(src);
    if (!match || !(card ? listingCovers : listingPhotos).has(match[2])) return '';
    return match[1] + 'listing-previews/' + match[2] + (card ? '.card.webp' : '.webp');
}
