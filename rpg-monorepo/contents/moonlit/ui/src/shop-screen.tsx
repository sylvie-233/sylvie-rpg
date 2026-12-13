import { useEffect, useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import {
  Button,
  EmptyHint,
  Icon,
  KIND_LABEL,
  Panel,
  statBonuses,
  useTranslate,
} from './ui-kit';

export function ShopScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const shop = state.shop;
  const [tab, setTab] = useState<'buy' | 'sell'>('buy');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.repeat) {
        controller.closeShop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller]);

  if (!shop) {
    return null;
  }

  return (
    <div className="rpg-shop-layer">
      <div className="rpg-shop">
        <header className="rpg-shop-header">
          <div>
            <p className="rpg-menu-kicker">TRADING POST</p>
            <h2>{shop.name}</h2>
          </div>
          <div className="rpg-shop-gold">
            <Icon name="silver-coin" size={22} />
            {t('持有金币')} <strong>{shop.gold} G</strong>
            {shop.currency ? (
              <span className="rpg-shop-currency">
                <Icon name={shop.currency.icon} size={20} />
                {shop.currency.name} <strong>{shop.currency.owned}</strong>
              </span>
            ) : null}
          </div>
          <Button variant="ghost" onClick={() => controller.closeShop()}>
            {t('离开商店')} <kbd>Esc</kbd>
          </Button>
        </header>

        <div className="rpg-shop-toolbar">
          <div className="rpg-segmented">
            <Button variant={tab === 'buy' ? 'primary' : 'ghost'} onClick={() => setTab('buy')}>
              {t('购买')}
            </Button>
            <Button variant={tab === 'sell' ? 'primary' : 'ghost'} onClick={() => setTab('sell')}>
              {t('出售')}
            </Button>
          </div>
          <div className="rpg-shop-quantity">
            <span>{t('数量')}</span>
            {[1, 5, 10].map((value) => (
              <Button
                key={value}
                variant={quantity === value ? 'primary' : 'ghost'}
                onClick={() => setQuantity(value)}
              >
                ×{value}
              </Button>
            ))}
          </div>
        </div>

        <div className="rpg-shop-list">
          {tab === 'buy' ? (
            shop.buy.length === 0 ? (
              <EmptyHint>{t('这家店暂时没有商品。')}</EmptyHint>
            ) : (
              shop.buy.map((entry) => {
                const total = entry.price * quantity;
                const stock = entry.stock;
                const soldOut = stock !== undefined && stock <= 0;
                const notEnoughStock = stock !== undefined && stock < quantity;
                const unit = shop.currency?.name ?? 'G';
                const affordable = shop.currency
                  ? shop.currency.owned >= total
                  : shop.gold >= total;
                return (
                  <Panel className="rpg-shop-item" key={entry.item.id}>
                    <div className="rpg-shop-item-main">
                      <Icon name={entry.item.icon} size={42} />
                      <div>
                        <header>
                          <h3>{entry.item.name}</h3>
                          <span className="rpg-tag">{t(KIND_LABEL[entry.item.kind])}</span>
                        </header>
                        <p>{entry.item.description}</p>
                        {statBonuses(entry.item.stats, t) ? (
                          <p className="rpg-item-stats">{statBonuses(entry.item.stats, t)}</p>
                        ) : null}
                        <p className="rpg-muted">
                          {t('持有 {count}', { count: entry.owned })}
                          {stock === undefined
                            ? ` · ${t('不限量')}`
                            : stock <= 0
                              ? ` · ${t('今日售罄')}`
                              : ` · ${t('库存 {count}', { count: stock })}`}
                        </p>
                      </div>
                    </div>
                    <div className="rpg-shop-item-buy">
                      <span>
                        {t('{price} {unit} / 件', { price: entry.price, unit })}
                      </span>
                      <Button
                        variant="primary"
                        disabled={!affordable || soldOut || notEnoughStock}
                        onClick={() => controller.shopBuy(entry.item.id, quantity)}
                      >
                        {t('购买 ×{count}', { count: quantity })}
                        <small>
                          {total} {unit}
                        </small>
                      </Button>
                    </div>
                  </Panel>
                );
              })
            )
          ) : shop.sell.length === 0 ? (
            <EmptyHint>{t('没有可以出售的物品。')}</EmptyHint>
          ) : (
            shop.sell.map((entry) => (
              <Panel className="rpg-shop-item" key={entry.item.id}>
                <div className="rpg-shop-item-main">
                  <Icon name={entry.item.icon} size={42} />
                  <div>
                    <header>
                      <h3>{entry.item.name}</h3>
                      <span className="rpg-tag">{t(KIND_LABEL[entry.item.kind])}</span>
                    </header>
                    <p>{entry.item.description}</p>
                    <p className="rpg-muted">
                      {t('持有 {count}', { count: entry.owned })}
                      {entry.owned <= 0 ? ` · ${t('装备中的物品不可出售')}` : ''}
                    </p>
                  </div>
                </div>
                <div className="rpg-shop-item-buy">
                  <span>{t('{price} G / 件', { price: entry.price })}</span>
                  <Button
                    variant="primary"
                    disabled={entry.owned < quantity}
                    onClick={() => controller.shopSell(entry.item.id, quantity)}
                  >
                    {t('出售 ×{count}', { count: quantity })}
                    <small>{entry.price * quantity} G</small>
                  </Button>
                </div>
              </Panel>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
