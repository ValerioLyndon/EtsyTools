// ==UserScript==
// @name             Block Etsy Sellers
// @description      Block etsy sellers from search.
// @author           Valerio Lyndon
// @namespace        V.L
// @version          1.0
// @license          AGPL-3.0-or-later
// @grant            GM.setValue
// @grant            GM.getValue
// @grant            GM.deleteValue
// @grant            GM.listValues
// @match            https://www.etsy.com/*
// @run-at           document-end
// ==/UserScript==

"use strict";

// Global Variables

var lang = location.pathname.split('/')[1];
var blockedSellers = {};
var blockedSellerNames = [];
const globalCss = `
	/* block  button */
	.sjadkhuiobvjjsyrhiokopihbuj {
		display: inline-block;
		background: none;
		border: none;
		border-radius: 99px;
		color: black;
		font-weight: 900;
		cursor: pointer;
		-moz-appearance: none;
		appearance: none;
	}
	.sjadkhuiobvjjsyrhiokopihbuj:hover {
		color: red;
		text-decoration: underline;
		text-decoration-thickness: 2px;
	}

	/* settings btn */
	.bvuhnapoibyxnepoiamnbu {
		border: 2px solid #222;
		font-weight: bold;
		font-size: .8em;
		padding: .2em .4em;
		cursor: pointer;
		border-radius: 99px;
	}

	/* settings page */

	.overlay-iopbjnauioopaskhnhgiajkwe {
		position: fixed;
		inset: 0;
		z-index: 9999;
		background: #0008;
		padding: 50px;
		overflow: auto;
	}

	.container-bjiojajnpaopkbnurt {
		min-width: 400px;
		max-width: 1200px;
		min-height: 600px;
		padding: 20px;
		background: #fff;
		border-radius: 30px;
		margin: 0 auto;
	}
`;


// Common functions

async function getBlockedSellers( ){
	let sellers = {}
	const values = await GM.listValues();
	for( let val of values ){
		if(!( val.startsWith('seller-') )){
			continue;
		}
		const sellerData = await GM.getValue(val)
		sellers[sellerData['seller_id']] = sellerData;
	}
	return sellers;
}

function isSellerBlocked( sellerIdOrSlug ){
	if( typeof(sellerIdOrSlug) === 'number' ){
		return Object.keys(blockedSellers).includes(sellerIdOrSlug);
	}
	if( typeof(sellerIdOrSlug) === 'string' ){
		return blockedSellerNames.includes(sellerIdOrSlug);
	}
	throw Error('ValueError');
}

async function blockSeller( sellerSlug, reason = '' ){
	const sellerId = await getSellerIdFromEtsy(sellerSlug);
	let existingBlock = await GM.getValue(`seller-${sellerId}`);
	let sellerData = existingBlock !== undefined ? existingBlock : {
		'seller_id': sellerId,
		'seller_names': [],
		'date_blocked': Date.now(),
		'reason': reason
	};
	sellerData['date_checked'] = Date.now();
	if( !sellerData['seller_names'].includes(sellerSlug) ){
		sellerData['seller_names'].push(sellerSlug);
	}

	try {
		await GM.setValue(`seller-${sellerId}`, sellerData);
		blockedSellers.push(sellerData);
		blockedSellerNames.push(sellerSlug);
		return true
	}
	catch {
		alert('Failed to block. Error 5000, we don\'t know what happened.');
		return false
	}
}

async function unBlockSeller( sellerSlug ){
	if( !isSellerBlocked(sellerSlug) ){
		throw Error('Attempted to unblock seller that is not blocked.');
	}

	sellerId = getSellerIdFromBlockList(sellerSlug);
	try {
		await GM.deleteValue(`seller-${sellerId}`);
		return true
	}
	catch {
		alert('Failed to delete. This seller may not be blocked.');
		return false
	}
}

function getSellerIdFromBlockList( slug ){
	for( let data of blockedSellers ){
		if( data['seller_names'].includes(slug) ){
			return data['seller_id'];
		}
	}
	throw Error('Attempted to get seller id for a seller not in block list.')
}

async function getSellerIdFromEtsy( slug ){
	if( typeof(slug) !== 'string' ){
		throw 'ValueError: Seller slug not a string.';
	}

	const page = await fetch(`https://www.etsy.com/uk/shop/${slug}`);
	if( !page.ok ){
		throw 'Response not OK';
	}
	const html = await page.text();
	const doc = new DOMParser().parseFromString(html, 'text/html');
	return parseInt(doc.querySelector('[name="user_id"]').value);
}

function createBlockButton( seller ){
	const blockText = 'Block';
	const unBlockText = 'Unblock';

	seller = seller.trim();
	if( seller.includes(' ') ){
		throw Error('Seller contains spaces. Check that you are passing valid seller data to the createBlockButton function.');
	}
	let button = document.createElement('button');
	button.addEventListener('click', (defaultEvent)=>{
		defaultEvent.preventDefault();

		if( button.textContent === blockText ){
			const reason = prompt('Why are you blocking them? Feel free to leave this empty.');
			blockSeller( seller, reason )
			.then(result=>{
				if( result ){
					button.textContent = unBlockText;
				}
			});
		}
		else if( button.textContent === unBlockText ){
			unBlockSeller( seller )
			.then(result=>{
				if( result ){
					button.textContent = blockText;
				}
			});
		}
	});
	button.textContent = isSellerBlocked(seller) ? unBlockText : blockText;
	button.className = 'sjadkhuiobvjjsyrhiokopihbuj';
	return button;
}

function addStyle( css ){
	let dom = document.createElement('style');
	dom.textContent = css;
	document.head.append(dom);
}


// Page-specific functions

function handleSellerPage( ){
	const sellerSlug = document.querySelector('.shop-name-and-title-container h1').textContent;
	const followAreas = document.querySelectorAll('[data-action="follow-shop-button-container"]')
	for( let area of followAreas ){
		area.append(createBlockButton(sellerSlug));
	}
}

function handleSearchPage( ){
	const searchItems = document.querySelectorAll('[data-results-grid-container] > li, [data-narrowing-intent-search] li');
	let blockedItems = 0;
	let failedItems = 0;
	const processedClass = 'has-block-button';
	const contentTop = document.querySelector('.wt-justify-content-space-between:has(#search-filter-button)');
	console.log(searchItems);

	for( let i = 0; i < searchItems.length; i++ ){
		const item = searchItems[i];
		if( item.classList.contains(processedClass) ){
			continue;
		}

		const sellerNode = item.querySelector('[data-seller-name-container]');
		if( sellerNode === null ){
			failedItems++;
			continue;
		}

		const sellerName = sellerNode.querySelector('span[aria-hidden]:not(.wt-screen-reader-only):not(:has(>*))').textContent;
		if( blockedSellerNames.includes(sellerName) ){
			item.remove();
			blockedItems++;
		}
		else {
			sellerNode.append(createBlockButton(sellerName));
			item.classList.add(processedClass);
		}
	}

	if( failedItems > 0 ){
		setTimeout(()=>{
			handleSearchPage();
		}, 200);
	}

	contentTop.firstElementChild.append(`Blocked ${blockedItems} results with ${failedItems} failures.`)
}

function awaitSearchPage( ){
	const awaitDom = document.querySelector('.n-listing-card__price');

	setTimeout(() => {
		if( awaitDom !== null ){
			handleSearchPage();
		}
		else {
			awaitSearchPage();
		}
	}, 30);
}

function handleListingPage( ){
	const sellerArea = document.querySelector('#listing-page-cart .lp-shop-header');
	const sellerName = sellerArea.querySelector('a').textContent.trim();
	sellerArea.append(createBlockButton(sellerName));
}

// code to run no matter the loaded page.
function handleAnyPage( ){
	const settings = new settingsPage();

	const userMenu = document.querySelector('nav > ul');
	let scriptSettingsBtn = document.createElement('li');
  	scriptSettingsBtn.className = 'bvuhnapoibyxnepoiamnbu';
	scriptSettingsBtn.textContent = 'Script';
	scriptSettingsBtn.addEventListener('click', ()=>{
		settings.open();
	});
	userMenu.insertAdjacentElement('beforeend', scriptSettingsBtn);
}


class settingsPage {
	constructor( ){
		this.encasingNode = document.createElement('div');
		const overlay = document.createElement('div');
		const container = document.createElement('div');
		this.encasingNode.append(overlay);
		overlay.append(container);

		overlay.addEventListener('click', (ev)=>{
			if( ev.target == overlay ){
				this.close();
			}
		});

		overlay.className = 'overlay-iopbjnauioopaskhnhgiajkwe';
		container.className = 'container-bjiojajnpaopkbnurt';

		container.innerHTML = `
			<h1>Script Settings</h1>

			<span></span>

			<h4>Blocked Sellers</h4>
		`;

		const blockedSellersTable = document.createElement('table');
		blockedSellersTable.style.width = '100%';
		blockedSellersTable.style.textAlign = 'left';
		const thead = document.createElement('thead');
		thead.innerHTML = `
			<th>ID</th>
			<th>Known Aliases</th>
			<th>Reason</th>
			<th></th>
		`;
		const tbody = document.createElement('tbody');
		for( let sellerData of Object.values(blockedSellers) ){
			const row = document.createElement('tr');
			const sellerLinks = sellerData['seller_names'].map(name=>{return `<a href="https://${location.host}/${lang}/shop/${name}">${name}</a>`}).join(', ');
			row.innerHTML = `
				<td>${sellerData['seller_id']}</td>
				<td>${sellerLinks}</td>
				<td>${sellerData['reason']}</td>
			`;
			let btnCell = document.createElement('td');
			btnCell.append(createBlockButton(sellerData['seller_names'][0]));
			row.append(btnCell);
			tbody.append(row);
		}

		container.append(blockedSellersTable);
		blockedSellersTable.append(thead, tbody);
	}

	open( ){
		document.body.style.overflow = 'hidden';
		document.body.append(this.encasingNode);
	}

	close( ){
		document.body.style.overflow = '';
		this.encasingNode.remove();
	}
}


function main( ){
	addStyle(globalCss);

	// get URL path without language section
	const pathArray = location.pathname.split('/').slice(2,9999);
	const pathStr = pathArray.join('/')

	if( pathArray[0] === 'shop' ){
		console.log('[EtsyTools] Running seller page functions.');
		handleSellerPage();
	}
	else if( ['search', 'c'].includes(pathArray[0]) ){
		console.log('[EtsyTools] Running search page functions.');
		awaitSearchPage();
	}
	else if( pathArray[0] === 'listing' ){
		console.log('[EtsyTools] Running listing page functions.');
		handleListingPage();
	}

	console.log('[EtsyTools] Running generic page functions.');
	handleAnyPage();
}



// Runtime

getBlockedSellers()
.then(result => {
	blockedSellers = result;
	for( let sellerData of Object.values(blockedSellers) ){
		for( let name of sellerData['seller_names'] ){
			blockedSellerNames.push(name);
		}
	}
	main();
});